import logging
from collections.abc import Generator
from functools import lru_cache

from fastapi import Depends
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, URL
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class DatabaseNotConfigured(RuntimeError):
    pass


def create_database_engine(settings: Settings) -> Engine:
    url = settings.sqlalchemy_url()
    if url is None:
        raise DatabaseNotConfigured("DATABASE_URL is not configured")
    return _engine_for_url(
        url.render_as_string(hide_password=False),
        settings.db_pool_size,
        settings.db_max_overflow,
    )


@lru_cache(maxsize=8)
def _engine_for_url(url_value: str, pool_size: int, max_overflow: int) -> Engine:
    from sqlalchemy.engine import make_url

    url: URL = make_url(url_value)
    options: dict = {"pool_pre_ping": True, "hide_parameters": True}
    if url.drivername.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False}
    else:
        options.update(
            pool_size=pool_size,
            max_overflow=max_overflow,
            connect_args={"prepare_threshold": None, "connect_timeout": 5},
        )
    return create_engine(url, **options)


def check_database(settings: Settings) -> bool:
    if settings.sqlalchemy_url() is None:
        return False
    try:
        with create_database_engine(settings).connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except Exception as exc:
        logger.warning("Database connectivity check failed (%s)", type(exc).__name__)
        return False


def get_db(settings: Settings = Depends(get_settings)) -> Generator[Session, None, None]:
    engine = create_database_engine(settings)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    session = factory()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        if engine.dialect.name == "postgresql":
            try:
                session.execute(
                    text("SELECT set_config('app.organization_id', '', true), set_config('app.user_id', '', true)")
                )
                session.commit()
            except Exception:
                session.rollback()
        session.close()
