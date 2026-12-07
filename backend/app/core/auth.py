from dataclasses import dataclass
from functools import lru_cache

import jwt
from fastapi import Depends, Header, HTTPException, status
from jwt import PyJWKClient
from jwt.exceptions import (
    DecodeError,
    ExpiredSignatureError,
    InvalidAudienceError,
    InvalidIssuerError,
    InvalidSignatureError,
    InvalidTokenError,
)

from app.core.config import Settings, get_settings


@dataclass(frozen=True)
class AuthenticatedUser:
    subject: str
    email: str | None = None
    role: str | None = None


class AuthenticationConfigurationError(RuntimeError):
    pass


class SigningKeyUnavailableError(RuntimeError):
    pass


@lru_cache(maxsize=8)
def _jwks_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(
        jwks_url,
        cache_keys=True,
        max_cached_keys=16,
        lifespan=3600,
    )


def verify_supabase_access_token(token: str, settings: Settings) -> AuthenticatedUser:
    secret = settings.supabase_jwt_secret.get_secret_value().strip() if settings.supabase_jwt_secret else ""
    supabase_url = (settings.supabase_url or "").strip().rstrip("/")

    if secret:
        signing_key = secret
        algorithms = ["HS256"]
    else:
        if settings.supabase_jwks_url:
            jwks_url = settings.supabase_jwks_url.strip()
        elif supabase_url:
            jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
        else:
            raise AuthenticationConfigurationError(
                "SUPABASE_URL or SUPABASE_JWKS_URL is required for JWT verification"
            )
        try:
            signing_key = _jwks_client(jwks_url).get_signing_key_from_jwt(token).key
        except Exception as exc:
            raise SigningKeyUnavailableError("Signing key could not be resolved") from exc
        try:
            header = jwt.get_unverified_header(token)
            algorithm = header.get("alg")
        except DecodeError as exc:
            raise exc
        if algorithm not in {"RS256", "PS256", "ES256"}:
            raise InvalidTokenError("Unsupported signing algorithm")
        algorithms = [algorithm]

    issuer = settings.supabase_jwt_issuer or (f"{supabase_url}/auth/v1" if supabase_url else None)
    if not issuer:
        raise AuthenticationConfigurationError(
            "SUPABASE_JWT_ISSUER or SUPABASE_URL is required for JWT verification"
        )

    try:
        payload = jwt.decode(
            token,
            signing_key,
            algorithms=algorithms,
            audience=settings.supabase_jwt_audience,
            issuer=issuer,
            options={"require": ["exp", "aud", "iss", "sub"]},
        )
    except (ExpiredSignatureError, InvalidAudienceError, InvalidIssuerError, InvalidSignatureError, DecodeError, InvalidTokenError):
        raise

    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject.strip():
        raise InvalidTokenError("Missing subject")
    return AuthenticatedUser(
        subject=subject,
        email=payload.get("email") if isinstance(payload.get("email"), str) else None,
        role=payload.get("role") if isinstance(payload.get("role"), str) else None,
    )


def require_authenticated_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedUser:
    if not authorization:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    scheme, separator, token = authorization.partition(" ")
    if separator != " " or scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed bearer token")

    try:
        return verify_supabase_access_token(token.strip(), settings)
    except AuthenticationConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured",
        ) from exc
    except SigningKeyUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication signing keys are unavailable",
        ) from exc
    except (ExpiredSignatureError, InvalidAudienceError, InvalidIssuerError, InvalidSignatureError, DecodeError, InvalidTokenError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        )
