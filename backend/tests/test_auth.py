from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.auth import AuthenticatedUser, verify_supabase_access_token
from app.core.config import Settings
from app.main import create_app


SECRET = "test-only-supabase-jwt-secret-32-bytes-long"
ISSUER = "https://test-project.supabase.co/auth/v1"


def token(payload=None, secret=SECRET, algorithm="HS256"):
    now = datetime.now(timezone.utc)
    claims = {
        "sub": "test-user",
        "email": "test@example.com",
        "role": "authenticated",
        "aud": "authenticated",
        "iss": ISSUER,
        "exp": now + timedelta(minutes=10),
        "iat": now,
    }
    claims.update(payload or {})
    return jwt.encode(claims, secret, algorithm=algorithm)


def test_health_endpoint_is_public():
    app = create_app(Settings(app_env="test"))
    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200


def test_protected_route_rejects_missing_bearer_token():
    app = create_app(Settings(app_env="test", supabase_url="https://test-project.supabase.co"))
    with TestClient(app) as client:
        response = client.get("/api/v1/communities")
    assert response.status_code == 401
    assert response.json()["detail"] == "Missing bearer token"


def test_protected_route_rejects_malformed_bearer_token():
    app = create_app(Settings(app_env="test", supabase_jwt_secret=SecretStr(SECRET), supabase_url="https://test-project.supabase.co"))
    with TestClient(app) as client:
        response = client.get("/api/v1/communities", headers={"Authorization": "Basic abc"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Malformed bearer token"


def test_missing_auth_configuration_returns_503():
    app = create_app(Settings(app_env="test"))
    with TestClient(app) as client:
        response = client.get("/api/v1/communities", headers={"Authorization": "Bearer test"})
    assert response.status_code == 503


def test_valid_token_returns_authenticated_identity():
    settings = Settings(
        app_env="test",
        supabase_url="https://test-project.supabase.co",
        supabase_jwt_secret=SecretStr(SECRET),
    )
    user = verify_supabase_access_token(token(), settings)
    assert user == AuthenticatedUser(
        subject="test-user",
        email="test@example.com",
        role="authenticated",
    )


def test_invalid_signature_expired_issuer_and_audience_are_rejected():
    settings = Settings(
        app_env="test",
        supabase_url="https://test-project.supabase.co",
        supabase_jwt_secret=SecretStr(SECRET),
    )
    from jwt import InvalidSignatureError, ExpiredSignatureError, InvalidIssuerError, InvalidAudienceError

    for candidate, expected in [
        (token(secret="wrong-test-jwt-secret-32-bytes-long"), InvalidSignatureError),
        (token({"exp": datetime.now(timezone.utc) - timedelta(minutes=1)}), ExpiredSignatureError),
        (token({"iss": "https://wrong.example/auth/v1"}), InvalidIssuerError),
        (token({"aud": "wrong-audience"}), InvalidAudienceError),
    ]:
        try:
            verify_supabase_access_token(candidate, settings)
        except expected:
            pass
        else:
            raise AssertionError(f"Expected {expected.__name__}")
