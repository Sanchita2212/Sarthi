from functools import lru_cache
from ipaddress import ip_address
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["development", "staging", "production", "test"] = "development"
    database_url: SecretStr | None = None
    cors_origins: str = ""
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=5, ge=0, le=100)
    supabase_url: str | None = None
    supabase_jwt_secret: SecretStr | None = None
    supabase_jwt_issuer: str | None = None
    supabase_jwt_audience: str = "authenticated"
    supabase_jwks_url: str | None = None
    test_postgres_database_url: SecretStr | None = None
    test_postgres_migration_database_url: SecretStr | None = None
    test_postgres_project_ref: str | None = None
    test_postgres_schema: str = "public"

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def sqlalchemy_url(self) -> URL | None:
        if self.database_url is None or not self.database_url.get_secret_value().strip():
            return None
        raw_url = self.database_url.get_secret_value().strip()
        try:
            url = make_url(raw_url)
        except Exception as exc:
            raise ValueError("DATABASE_URL is not a valid SQLAlchemy URL") from exc

        if url.drivername in {"postgres", "postgresql"}:
            url = url.set(drivername="postgresql+psycopg")
        elif url.drivername not in {"postgresql+psycopg", "sqlite", "sqlite+pysqlite"}:
            raise ValueError("DATABASE_URL must use PostgreSQL or SQLite")

        if url.drivername.startswith("postgresql"):
            query = dict(url.query)
            host = (url.host or "").strip("[]").lower()
            is_local = host in {"localhost", "host.docker.internal"} or not host
            if not is_local:
                try:
                    is_local = ip_address(host).is_loopback
                except ValueError:
                    is_local = False
            if not is_local:
                if query.get("sslmode") in {"disable", "allow", "prefer"}:
                    raise ValueError("Hosted PostgreSQL connections must use TLS")
                query.setdefault("sslmode", "require")
                url = url.set(query=query)
        return url

    def safe_database_target(self) -> str:
        url = self.sqlalchemy_url()
        if url is None:
            return "not configured"
        safe = URL.create(
            drivername=url.drivername,
            host=url.host,
            port=url.port,
            database=url.database,
        ).render_as_string(hide_password=True)
        return safe[:160]


@lru_cache
def get_settings() -> Settings:
    return Settings()
