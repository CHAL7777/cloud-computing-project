"""Amazon Cognito auth mode, against moto's in-process Cognito user pool.

moto signs its tokens with a fixed RSA key that ships inside the package, so the real
CognitoTokenVerifier (issuer, client_id, token_use, groups, RS256 signature) runs
unchanged; only the key source is swapped, because there is no network in tests.

moto gaps, stubbed here: it accepts any confirmation code, and it does not implement
ResendConfirmationCode or RevokeToken.
"""

import gzip
import json
from pathlib import Path

import boto3
import jwt
import moto.cognitoidp
import pytest
from fastapi.testclient import TestClient

from app.container import build_container, get_container
from app.main import create_app
from app.security.tokens import CognitoTokenVerifier
from app.services.auth import CognitoAuthService
from app.services.identity import CognitoIdentity

PASSWORD = "learn-anywhere-1"


class MotoSigningKeys:
    """Stands in for PyJWKClient: returns moto's public key for the token's kid."""

    def __init__(self) -> None:
        path = Path(moto.cognitoidp.__file__).parent / "resources" / "jwks-public.json.gz"
        self._keys = jwt.PyJWKSet.from_dict(json.loads(gzip.decompress(path.read_bytes())))

    def get_signing_key_from_jwt(self, token: str):
        kid = jwt.get_unverified_header(token)["kid"]
        return next(key for key in self._keys.keys if key.key_id == kid)


@pytest.fixture
def pool(aws):
    idp = boto3.client("cognito-idp", region_name="us-east-1")
    pool_id = idp.create_user_pool(
        PoolName="edustream-test",
        UsernameAttributes=["email"],
        AutoVerifiedAttributes=["email"],
        UsernameConfiguration={"CaseSensitive": False},
        Policies={"PasswordPolicy": {"MinimumLength": 8, "RequireLowercase": True,
                                     "RequireNumbers": True, "RequireUppercase": False,
                                     "RequireSymbols": False}},
    )["UserPool"]["Id"]
    client_id = idp.create_user_pool_client(
        UserPoolId=pool_id, ClientName="web",
        ExplicitAuthFlows=["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
    )["UserPoolClient"]["ClientId"]
    for group in ("STUDENT", "INSTRUCTOR"):
        idp.create_group(GroupName=group, UserPoolId=pool_id)

    calls: dict[str, list] = {"resend": [], "revoke": []}
    idp.resend_confirmation_code = lambda **kw: calls["resend"].append(kw) or {}
    idp.revoke_token = lambda **kw: calls["revoke"].append(kw) or {}
    return {"idp": idp, "pool_id": pool_id, "client_id": client_id, "calls": calls}


@pytest.fixture
def container(settings, aws, pool):
    cognito = settings.model_copy(update={
        "auth_mode": "cognito", "jwt_private_key_pem": None,
        "cognito_user_pool_id": pool["pool_id"], "cognito_app_client_id": pool["client_id"],
    })
    built = build_container(cognito)
    verifier = CognitoTokenVerifier("us-east-1", pool["pool_id"], pool["client_id"],
                                    jwks_client=MotoSigningKeys())
    built.token_verifier = verifier
    built.auth = CognitoAuthService(
        built.users, CognitoIdentity(pool["idp"], pool["pool_id"], pool["client_id"]), verifier)
    return built


@pytest.fixture
def client(settings, container):
    app = create_app(settings)
    app.dependency_overrides[get_container] = lambda: container
    with TestClient(app) as test_client:
        yield test_client


def sign_up(client, email="abebe@example.et", role="STUDENT", name="Abebe Kebede"):
    response = client.post("/auth/register", json={
        "fullName": name, "email": email, "password": PASSWORD, "role": role})
    assert response.status_code == 201, response.text
    return response.json()


def verified_session(client, email="abebe@example.et", role="STUDENT"):
    sign_up(client, email=email, role=role)
    assert client.post("/auth/confirm", json={"email": email, "code": "123456"}).status_code == 200
    response = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return response.json()


def test_register_creates_unconfirmed_cognito_user_with_role_group_and_profile(client, pool,
                                                                               container):
    body = sign_up(client, email="Abebe@Example.ET")
    assert body["confirmationRequired"] is True
    assert body["email"] == "abebe@example.et"

    user = pool["idp"].admin_get_user(UserPoolId=pool["pool_id"], Username="abebe@example.et")
    assert user["UserStatus"] == "UNCONFIRMED"
    assert body["userId"] == user["Username"]  # the profile is keyed by the Cognito sub
    groups = pool["idp"].admin_list_groups_for_user(UserPoolId=pool["pool_id"],
                                                    Username=body["userId"])["Groups"]
    assert [g["GroupName"] for g in groups] == ["STUDENT"]
    assert container.users.get(body["userId"])["fullName"] == "Abebe Kebede"
    assert "passwordHash" not in container.users.get(body["userId"])


def test_login_requires_a_verified_email(client):
    sign_up(client)
    response = client.post("/auth/login", json={"email": "abebe@example.et", "password": PASSWORD})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "email_not_confirmed"


def test_verified_user_gets_tokens_that_the_api_accepts(client):
    session = verified_session(client)
    assert session["tokenType"] == "Bearer"
    assert session["refreshToken"]
    assert session["user"]["role"] == "STUDENT"
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {session['accessToken']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "abebe@example.et"


def test_role_comes_from_the_cognito_group(client):
    instructor = verified_session(client, email="tigist@example.et", role="INSTRUCTOR")
    student = verified_session(client, email="abebe@example.et", role="STUDENT")
    course = {"title": "Intro to Cloud", "description": "", "priceETB": 0}
    as_instructor = client.post("/courses", json=course,
                                headers={"Authorization": f"Bearer {instructor['accessToken']}"})
    as_student = client.post("/courses", json=course,
                             headers={"Authorization": f"Bearer {student['accessToken']}"})
    assert as_instructor.status_code == 201
    assert as_instructor.json()["instructorName"] == "Abebe Kebede"  # name from the profile
    assert as_student.status_code == 403


def test_wrong_password_and_unknown_email_are_indistinguishable(client):
    verified_session(client)
    wrong = client.post("/auth/login",
                        json={"email": "abebe@example.et", "password": "nope-nope-1"})
    unknown = client.post("/auth/login", json={"email": "who@example.et", "password": PASSWORD})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_confirmed_email_cannot_be_registered_again(client):
    verified_session(client)
    again = client.post("/auth/register", json={
        "fullName": "Someone Else", "email": "ABEBE@example.et", "password": PASSWORD})
    assert again.status_code == 409


def test_unfinished_sign_up_can_be_started_over(client, pool, container):
    first = sign_up(client, name="Typo Name")
    second = sign_up(client, name="Abebe Kebede")
    assert second["userId"] != first["userId"]
    assert container.users.get(first["userId"]) is None
    assert container.users.get_by_email("abebe@example.et")["userId"] == second["userId"]


def test_cognito_password_policy_message_reaches_the_user(client):
    response = client.post("/auth/register", json={
        "fullName": "A B", "email": "weak@example.et", "password": "lettersonly",
        "role": "STUDENT"})
    assert response.status_code == 422
    assert response.json()["error"]["message"]


def test_failed_registration_is_rolled_back_in_cognito(client, pool, container, monkeypatch):
    def broken(_user):
        raise RuntimeError("dynamodb unavailable")

    monkeypatch.setattr(container.users, "put_profile", broken)
    with pytest.raises(RuntimeError):
        client.post("/auth/register", json={
            "fullName": "A B", "email": "rollback@example.et", "password": PASSWORD})
    users = pool["idp"].list_users(UserPoolId=pool["pool_id"])["Users"]
    assert users == []


def test_refresh_issues_a_new_access_token(client):
    session = verified_session(client)
    refreshed = client.post("/auth/refresh", json={"refreshToken": session["refreshToken"]})
    assert refreshed.status_code == 200
    body = refreshed.json()
    assert body["accessToken"] and body["user"]["email"] == "abebe@example.et"
    assert "refreshToken" not in body  # Cognito keeps the same refresh token
    bad = client.post("/auth/refresh", json={"refreshToken": "x" * 40})
    assert bad.status_code == 401


def test_logout_revokes_the_refresh_token(client, pool):
    session = verified_session(client)
    response = client.post("/auth/logout", json={"refreshToken": session["refreshToken"]})
    assert response.status_code == 204
    assert pool["calls"]["revoke"] == [{"Token": session["refreshToken"],
                                        "ClientId": pool["client_id"]}]


def test_password_reset_flow_without_account_enumeration(client):
    verified_session(client)
    known = client.post("/auth/forgot-password", json={"email": "abebe@example.et"})
    unknown = client.post("/auth/forgot-password", json={"email": "who@example.et"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()

    reset = client.post("/auth/reset-password", json={
        "email": "abebe@example.et", "code": "123456", "password": "brand-new-pass-2"})
    assert reset.status_code == 200
    login = client.post("/auth/login", json={"email": "abebe@example.et",
                                             "password": "brand-new-pass-2"})
    assert login.status_code == 200


def test_resend_code_answers_the_same_for_everyone(client, pool):
    sign_up(client)
    known = client.post("/auth/resend-code", json={"email": "abebe@example.et"})
    unknown = client.post("/auth/resend-code", json={"email": "who@example.et"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert pool["calls"]["resend"][0]["Username"] == "abebe@example.et"


def test_tokens_from_another_app_client_are_rejected(client, pool):
    verified_session(client)
    other = pool["idp"].create_user_pool_client(
        UserPoolId=pool["pool_id"], ClientName="other",
        ExplicitAuthFlows=["ALLOW_USER_PASSWORD_AUTH"])["UserPoolClient"]["ClientId"]
    foreign = pool["idp"].initiate_auth(
        ClientId=other, AuthFlow="USER_PASSWORD_AUTH",
        AuthParameters={"USERNAME": "abebe@example.et", "PASSWORD": PASSWORD},
    )["AuthenticationResult"]["AccessToken"]
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {foreign}"})
    assert response.status_code == 401


def test_missing_profile_is_restored_from_cognito_on_login(client, container):
    user = sign_up(client)
    client.post("/auth/confirm", json={"email": "abebe@example.et", "code": "123456"})
    container.users.delete(user["userId"], "abebe@example.et")
    response = client.post("/auth/login", json={"email": "abebe@example.et", "password": PASSWORD})
    assert response.status_code == 200
    assert response.json()["user"]["fullName"] == "Abebe Kebede"
    assert container.users.get(user["userId"])["role"] == "STUDENT"


def test_confirmation_code_format_is_validated(client):
    response = client.post("/auth/confirm", json={"email": "abebe@example.et", "code": "12ab"})
    assert response.status_code == 422


def test_malformed_tokens_are_rejected_not_crashing(client):
    for token in ("not.a.jwt", "x" * 50, "a.b"):
        response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert response.status_code == 401, token


def test_key_endpoint_outage_is_a_502_not_a_sign_out(client, container):
    """A 401 would make every browser drop its session; an outage must look like one."""
    session = verified_session(client)

    class Unreachable:
        def get_signing_key_from_jwt(self, token):
            raise jwt.PyJWKClientConnectionError("timed out")

    container.token_verifier._jwks = Unreachable()
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {session['accessToken']}"})
    assert response.status_code == 502
