import pytest
from uuid import uuid4
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.database import get_db
from app.main import create_app
from app.models import Base
from app.models.entities import Organization, OrganizationMembership
from app.core.auth import AuthenticatedUser, require_authenticated_user


@pytest.fixture
def db_engine(tmp_path):
    database_path = tmp_path / "sarthi_test.sqlite3"
    engine = create_engine(
        f"sqlite:///{database_path}",
        connect_args={"check_same_thread": False},
        hide_parameters=True,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client(db_engine):
    test_sessions = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)
    organization = Organization(id=uuid4(), name="Test Organization", slug="test-org", status="active")
    membership = OrganizationMembership(
        id=uuid4(),
        organization=organization,
        user_id="test-user",
        role="owner",
        status="active",
    )
    with test_sessions() as setup:
        setup.add_all([organization, membership])
        setup.commit()
    app = create_app(
        Settings(
            app_env="test",
            database_url=SecretStr(str(db_engine.url)),
            cors_origins="http://localhost:5173",
        )
    )

    def override_get_db():
        session = test_sessions()
        session.info["organization_id"] = organization.id
        session.info["user_id"] = "test-user"
        try:
            yield session
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_authenticated_user] = lambda: AuthenticatedUser(
        subject="test-user",
        email="test@example.com",
        role="authenticated",
    )
    with TestClient(app) as test_client:
        yield test_client
