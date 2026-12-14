import time

import jwt
import pytest
from cryptography.hazmat.primitives import serialization

from app.errors import UnauthorizedError
from app.security.passwords import hash_password, verify_password
from app.security.tokens import CognitoTokenVerifier, LocalTokenService, generate_private_key_pem


# ---- Passwords -------------------------------------------------------------------------
def test_password_roundtrip_and_rejection():
    encoded = hash_password("s3cret-pass")
    assert encoded.startswith("scrypt$")
    assert verify_password("s3cret-pass", encoded)
    assert not verify_password("wrong-pass", encoded)


def test_same_password_gets_different_salt():
    assert hash_password("same-password") != hash_password("same-password")


@pytest.mark.parametrize("bad", ["", "plain", "md5$abc", "scrypt$x$y$z$a$b"])
def test_malformed_hash_is_rejected_not_crashing(bad):
    assert verify_password("anything", bad) is False


# ---- Local tokens ----------------------------------------------------------------------
@pytest.fixture
def tokens(private_key_pem):
    return LocalTokenService(private_key_pem, "edustream-local", "edustream-api", 3600)


def test_issue_and_verify(tokens):
    token, ttl = tokens.issue("usr_1", "INSTRUCTOR", "t@example.et")
    principal = tokens.verify(token)
    assert (principal.user_id, principal.role, ttl) == ("usr_1", "INSTRUCTOR", 3600)
    assert jwt.get_unverified_header(token)["kid"] == tokens.kid


def test_expired_token_rejected(private_key_pem):
    service = LocalTokenService(private_key_pem, "edustream-local", "edustream-api", 300)
    token, _ = service.issue("usr_1", "STUDENT", "s@example.et")
    claims = jwt.decode(token, options={"verify_signature": False})
    claims["exp"] = int(time.time()) - 120  # beyond the 30 s leeway
    expired = jwt.encode(claims, service._private_key, "RS256")
    with pytest.raises(UnauthorizedError, match="expired"):
        service.verify(expired)


def test_token_from_other_key_rejected(tokens):
    other = LocalTokenService(generate_private_key_pem(), "edustream-local", "edustream-api", 60)
    token, _ = other.issue("usr_1", "STUDENT", "s@example.et")
    with pytest.raises(UnauthorizedError):
        tokens.verify(token)


def test_wrong_audience_rejected(private_key_pem, tokens):
    other_aud = LocalTokenService(private_key_pem, "edustream-local", "another-api", 60)
    token, _ = other_aud.issue("usr_1", "STUDENT", "s@example.et")
    with pytest.raises(UnauthorizedError):
        tokens.verify(token)


def test_alg_none_and_key_confusion_rejected(tokens):
    claims = {"sub": "usr_1", "role": "INSTRUCTOR", "iss": "edustream-local",
              "aud": "edustream-api", "iat": int(time.time()), "exp": int(time.time()) + 60}
    unsigned = jwt.encode(claims, key=None, algorithm="none")
    with pytest.raises(UnauthorizedError):
        tokens.verify(unsigned)
    # Classic attack: sign with HS256 using the *public* key as the HMAC secret.
    public_pem = tokens._public_key.public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    import base64
    import hashlib
    import hmac as hmac_mod
    import json

    def b64(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).decode().rstrip("=")

    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = b64(json.dumps(claims).encode())
    signature = b64(hmac_mod.new(public_pem, f"{header}.{payload}".encode(),
                                 hashlib.sha256).digest())
    with pytest.raises(UnauthorizedError):
        tokens.verify(f"{header}.{payload}.{signature}")


def test_tampered_role_rejected(tokens):
    token, _ = tokens.issue("usr_1", "STUDENT", "s@example.et")
    header, payload, signature = token.split(".")
    import base64
    import json
    claims = json.loads(base64.urlsafe_b64decode(payload + "=="))
    claims["role"] = "INSTRUCTOR"
    forged = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    with pytest.raises(UnauthorizedError):
        tokens.verify(f"{header}.{forged}.{signature}")


def test_jwks_exposes_public_key_only(tokens):
    keys = tokens.jwks()["keys"]
    assert keys[0]["kid"] == tokens.kid and keys[0]["kty"] == "RSA"
    assert "d" not in keys[0]  # the private exponent must never be published


# ---- Cognito verifier (simulated Cognito tokens; no real user pool involved) ----------
class _FakeJwk:
    def __init__(self, key):
        self.key = key


@pytest.fixture
def cognito(monkeypatch, private_key_pem):
    key = serialization.load_pem_private_key(private_key_pem.encode(), password=None)
    verifier = CognitoTokenVerifier("eu-west-1", "eu-west-1_pool", "client-123")
    monkeypatch.setattr(verifier._jwks, "get_signing_key_from_jwt",
                        lambda token: _FakeJwk(key.public_key()))

    def make(**overrides):
        now = int(time.time())
        claims = {"sub": "cognito-sub-1", "iss": verifier.issuer, "token_use": "access",
                  "client_id": "client-123", "cognito:groups": ["INSTRUCTOR"],
                  "iat": now, "exp": now + 300, **overrides}
        return jwt.encode(claims, key, "RS256")

    return verifier, make


def test_cognito_access_token_maps_group_to_role(cognito):
    verifier, make = cognito
    principal = verifier.verify(make())
    assert (principal.user_id, principal.role) == ("cognito-sub-1", "INSTRUCTOR")


@pytest.mark.parametrize("overrides", [
    {"client_id": "someone-elses-client"},
    {"token_use": "id"},
    {"cognito:groups": []},
    {"iss": "https://evil.example.com"},
])
def test_cognito_rejects_wrong_tokens(cognito, overrides):
    verifier, make = cognito
    with pytest.raises(UnauthorizedError):
        verifier.verify(make(**overrides))
