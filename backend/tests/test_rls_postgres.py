import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError


PREFLIGHT = Path(__file__).resolve().parents[1] / "scripts" / "preflight_postgres_rls.py"


def _test_url() -> str:
    test_url = os.getenv("TEST_POSTGRES_DATABASE_URL")
    if not test_url:
        pytest.fail(
            "TEST_POSTGRES_DATABASE_URL is not configured; "
            "no PostgreSQL RLS test may fall back to DATABASE_URL."
        )
    main_url = os.getenv("DATABASE_URL")
    if main_url and test_url == main_url:
        pytest.fail(
            "TEST_POSTGRES_DATABASE_URL matches DATABASE_URL. "
            "Use a separate disposable test database."
        )
    return test_url


def test_rls_preflight_safety():
    test_url = _test_url()
    result = subprocess.run(
        [sys.executable, str(PREFLIGHT)],
        env={**os.environ, "TEST_POSTGRES_DATABASE_URL": test_url},
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr.strip()
    assert "PREFLIGHT PASS" in result.stdout


def test_rls_missing_tenant_context_and_connection_reset():
    test_url = _test_url()
    engine = create_engine(test_url, pool_pre_ping=True)
    organization_a = "00000000-0000-0000-0000-000000000001"
    with engine.connect() as connection:
        result = connection.execute(text(
            "SELECT 1 FROM pg_tables "
            "WHERE schemaname = 'public' AND tablename = 'communities'"
        ))
        assert result.fetchone() is not None

        connection.execute(text("SELECT set_config('app.organization_id', '', true)"))
        missing = connection.execute(text(
            "SELECT count(*) FROM communities"
        )).scalar_one()
        assert missing == 0

        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(organization_a)})
        assert connection.execute(text(
            "SELECT count(*) FROM organizations "
            "WHERE id = :organization_id"
        ), {"organization_id": organization_a}).scalar_one() == 0

        connection.execute(text("SELECT set_config('app.organization_id', '', true)"))
        assert connection.execute(text(
            "SELECT count(*) FROM communities"
        )).scalar_one() == 0


def test_rls_cross_tenant_insert_update_delete():
    test_url = _test_url()
    engine = create_engine(test_url, pool_pre_ping=True)
    tenant_a = uuid4()
    tenant_b = uuid4()
    community_a = f"RLST-A-{uuid4().hex[:12]}"
    community_b = f"RLST-B-{uuid4().hex[:12]}"

    with engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO organizations (id, name, slug, status) "
            "VALUES (:id, :name, :slug, 'active')"
        ), [
            {"id": tenant_a, "name": "RLS Test A", "slug": f"rls-a-{tenant_a}"},
            {"id": tenant_b, "name": "RLS Test B", "slug": f"rls-b-{tenant_b}"},
        ])
        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(tenant_a)})
        connection.execute(text(
            "INSERT INTO communities (id, name, organization_id) "
            "VALUES (:id, :name, :tenant)"
        ), {"id": community_a, "name": "Tenant A", "tenant": tenant_a})

        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(tenant_b)})
        connection.execute(text(
            "INSERT INTO communities (id, name, organization_id) "
            "VALUES (:id, :name, :tenant)"
        ), {"id": community_b, "name": "Tenant B", "tenant": tenant_b})

        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(tenant_a)})
        try:
            connection.execute(text(
                "INSERT INTO communities (id, name, organization_id) "
                "VALUES (:id, :name, :tenant)"
            ), {"id": f"RLST-X-{uuid4().hex[:12]}", "name": "Forbidden", "tenant": tenant_b})
        except DBAPIError:
            connection.rollback()
            return

        assert connection.execute(text(
            "SELECT count(*) FROM communities WHERE id = :community"
        ), {"community": community_b}).scalar_one() == 0

        updated = connection.execute(text(
            "UPDATE communities SET name = 'Forbidden update' "
            "WHERE id = :community"
        ), {"community": community_b}).rowcount
        assert updated == 0

        deleted = connection.execute(text(
            "DELETE FROM communities WHERE id = :community"
        ), {"community": community_b}).rowcount
        assert deleted == 0

    engine.dispose()


def test_rls_connection_context_reset_and_reuse():
    test_url = _test_url()
    engine = create_engine(test_url, pool_size=2, max_overflow=0, pool_pre_ping=True)
    tenant_a = uuid4()
    tenant_b = uuid4()

    with engine.connect() as connection:
        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(tenant_a)})
        connection.execute(text(
            "SELECT set_config('app.user_id', 'rls-user-a', true)"
        ))

    with engine.connect() as connection:
        connection.execute(text(
            "SELECT set_config('app.organization_id', '', true)"
        ))
        connection.execute(text(
            "SELECT set_config('app.user_id', '', true)"
        ))
        assert connection.execute(text(
            "SELECT count(*) FROM communities"
        )).scalar_one() == 0

        connection.execute(text(
            "SELECT set_config('app.organization_id', :tenant, true)"
        ), {"tenant": str(tenant_b)})
        assert connection.execute(text(
            "SELECT count(*) FROM communities"
        )).scalar_one() == 0

    engine.dispose()


def test_rls_child_records_do_not_cross_organizations():
    test_url = _test_url()
    engine = create_engine(test_url, pool_pre_ping=True)
    with engine.connect() as connection:
        connection.execute(text(
            "SELECT set_config('app.organization_id', "
            "'00000000-0000-0000-0000-000000000001', true)"
        ))
        mismatches = [
            connection.execute(text(
                "SELECT count(*) FROM follow_ups f "
                "JOIN beneficiaries b ON b.id = f.beneficiary_id "
                "WHERE f.organization_id IS DISTINCT FROM b.organization_id"
            )).scalar_one(),
            connection.execute(text(
                "SELECT count(*) FROM follow_up_history h "
                "JOIN follow_ups f ON f.id = h.follow_up_id "
                "WHERE h.organization_id IS DISTINCT FROM f.organization_id"
            )).scalar_one(),
            connection.execute(text(
                "SELECT count(*) FROM community_session_outcomes o "
                "JOIN community_sessions s ON s.id = o.session_id "
                "WHERE o.organization_id IS DISTINCT FROM s.organization_id"
            )).scalar_one(),
            connection.execute(text(
                "SELECT count(*) FROM recommendation_reviews r "
                "JOIN recommendations q ON q.id = r.recommendation_id "
                "WHERE r.organization_id IS DISTINCT FROM q.organization_id"
            )).scalar_one(),
            connection.execute(text(
                "SELECT count(*) FROM audit_events a "
                "WHERE a.organization_id IS NULL"
            )).scalar_one(),
        ]
        assert mismatches == [0, 0, 0, 0, 0]
    engine.dispose()
