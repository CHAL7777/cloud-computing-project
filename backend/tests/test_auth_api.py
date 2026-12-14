from tests.conftest import register


def test_register_returns_user_without_password_hash(client):
    response = client.post("/auth/register", json={
        "fullName": "Hanna Bekele", "email": "Hanna@Example.ET",
        "password": "long-enough-1", "role": "STUDENT"})
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "hanna@example.et"  # normalized
    assert "passwordHash" not in body


def test_duplicate_email_is_rejected_case_insensitively(client):
    payload = {"fullName": "A B", "email": "dup@example.et", "password": "long-enough-1"}
    assert client.post("/auth/register", json=payload).status_code == 201
    again = client.post("/auth/register", json={**payload, "email": "DUP@example.et"})
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "conflict"


def test_login_failure_messages_do_not_reveal_which_part_was_wrong(client):
    client.post("/auth/register", json={"fullName": "A B", "email": "x@example.et",
                                        "password": "long-enough-1"})
    wrong_password = client.post("/auth/login", json={"email": "x@example.et", "password": "no"})
    unknown_user = client.post("/auth/login", json={"email": "nobody@example.et",
                                                     "password": "long-enough-1"})
    assert wrong_password.status_code == unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()
    assert wrong_password.headers["www-authenticate"] == "Bearer"


def test_me_requires_a_valid_token(client):
    headers, user = register(client)
    assert client.get("/auth/me", headers=headers).json()["userId"] == user["userId"]
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer not.a.jwt"}).status_code == 401


def test_registration_validation(client):
    response = client.post("/auth/register", json={"fullName": "A", "email": "not-an-email",
                                                   "password": "short", "role": "ADMIN"})
    assert response.status_code == 422
    fields = {d["field"] for d in response.json()["error"]["details"]}
    assert {"fullName", "email", "password", "role"} <= fields


def test_unknown_fields_are_rejected(client):
    response = client.post("/auth/register", json={"fullName": "A B", "email": "a@example.et",
                                                   "password": "long-enough-1", "isAdmin": True})
    assert response.status_code == 422


def test_jwks_endpoint(client):
    keys = client.get("/.well-known/jwks.json").json()["keys"]
    assert keys and keys[0]["alg"] == "RS256"


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_local_mode_needs_no_email_confirmation(client):
    response = client.post("/auth/register", json={
        "fullName": "Hanna Bekele", "email": "hanna@example.et", "password": "long-enough-1"})
    assert response.json()["confirmationRequired"] is False


def test_cognito_only_flows_explain_themselves_in_local_mode(client):
    for path, body in [
        ("/auth/confirm", {"email": "a@example.et", "code": "123456"}),
        ("/auth/forgot-password", {"email": "a@example.et"}),
        ("/auth/refresh", {"refreshToken": "x" * 40}),
    ]:
        response = client.post(path, json=body)
        assert response.status_code == 404, path
        assert response.json()["error"]["code"] == "not_supported"


def test_logout_is_harmless_in_local_mode(client):
    assert client.post("/auth/logout", json={}).status_code == 204
