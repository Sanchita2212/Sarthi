from pydantic import SecretStr

from app.core.config import Settings
from app.core.database import check_database


def test_hosted_postgres_url_requires_tls_and_redacts_credentials():
    settings = Settings(
        database_url=SecretStr("postgresql://private-user:private-password@db.example.test:5432/postgres")
    )
    url = settings.sqlalchemy_url()

    assert url.drivername == "postgresql+psycopg"
    assert url.query["sslmode"] == "require"
    assert "private-password" not in settings.safe_database_target()
    assert "private-user" not in settings.safe_database_target()


def test_local_postgres_does_not_require_tls_and_database_absence_is_safe():
    local = Settings(database_url=SecretStr("postgresql://user:pass@localhost:5432/sarthi"))
    assert "sslmode" not in local.sqlalchemy_url().query
    assert check_database(Settings(database_url=None)) is False


def test_hosted_postgres_refuses_tls_disabled_url():
    settings = Settings(
        database_url=SecretStr(
            "postgresql://user:pass@db.example.test:5432/sarthi?sslmode=disable"
        )
    )
    try:
        settings.sqlalchemy_url()
    except ValueError as exc:
        assert "must use TLS" in str(exc)
    else:
        raise AssertionError("Hosted PostgreSQL must reject disabled TLS")


def test_database_health_checks_only_the_isolated_sqlite_test_database(tmp_path):
    settings = Settings(database_url=SecretStr(f"sqlite:///{tmp_path / 'health.sqlite3'}"))
    assert check_database(settings) is True


def test_unavailable_database_check_does_not_log_connection_credentials(caplog):
    settings = Settings(
        database_url=SecretStr(
            "postgresql://private-user:private-password@127.0.0.1:1/sarthi"
        )
    )
    assert check_database(settings) is False
    assert "private-user" not in caplog.text
    assert "private-password" not in caplog.text
