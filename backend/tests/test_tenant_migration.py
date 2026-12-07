from pathlib import Path


def test_tenant_migration_contains_organization_models_and_postgresql_policies():
    migration = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "6f2c1b3d9a10_phase_10e2_tenant_isolation.py"
    )
    text = migration.read_text(encoding="utf-8")
    assert "create_table(" in text
    assert '"organizations"' in text
    assert '"organization_memberships"' in text
    assert "ENABLE ROW LEVEL SECURITY" in text
    assert "WITH CHECK" in text
    assert "current_setting('app.organization_id', true)" in text
    assert "Existing rows remain NULL" in text


def test_phase_10e2b_migration_contains_mobilizer_mapping_and_force_rls():
    migration = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "d7a1c2e4f901_phase_10e2b_security_closure.py"
    )
    text = migration.read_text(encoding="utf-8")
    assert '"user_id"' in text
    assert "FORCE ROW LEVEL SECURITY" in text
    assert "NO FORCE ROW LEVEL SECURITY" in text
    assert "organization_membership_insert" in text
