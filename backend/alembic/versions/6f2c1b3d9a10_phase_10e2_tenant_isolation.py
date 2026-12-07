"""Phase 10E-2 organization tenant isolation

Revision ID: 6f2c1b3d9a10
Revises: 2a4b59ea5413
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "6f2c1b3d9a10"
down_revision: Union[str, None] = "2a4b59ea5413"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


TENANT_TABLES = [
    "communities",
    "mobilizers",
    "beneficiaries",
    "guardians",
    "attendance_sessions",
    "attendance_records",
    "visits",
    "feedback",
    "follow_ups",
    "follow_up_history",
    "community_sessions",
    "community_session_outcomes",
    "recommendations",
    "recommendation_reviews",
    "audit_events",
]


def upgrade() -> None:
    op.create_table(
        "organizations",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.CheckConstraint("status IN ('active', 'suspended')", name="ck_organization_status"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_table(
        "organization_memberships",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.CheckConstraint("role IN ('owner', 'admin', 'supervisor', 'mobilizer', 'viewer')", name="ck_membership_role"),
        sa.CheckConstraint("status IN ('active', 'inactive')", name="ck_membership_status"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("organization_id", "user_id", name="uq_org_membership_org_user"),
    )
    op.create_index("ix_organization_memberships_organization_id", "organization_memberships", ["organization_id"], unique=False)
    op.create_index("ix_org_memberships_user_status", "organization_memberships", ["user_id", "status"], unique=False)

    bind = op.get_bind()
    for table in TENANT_TABLES:
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table(table) as batch_op:
                batch_op.add_column(sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=True))
                batch_op.create_foreign_key(
                    f"fk_{table}_organization_id",
                    "organizations",
                    ["organization_id"],
                    ["id"],
                    ondelete="CASCADE",
                )
                batch_op.create_index(f"ix_{table}_organization_id", ["organization_id"], unique=False)
        else:
            op.add_column(table, sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=True))
            op.create_foreign_key(
                f"fk_{table}_organization_id",
                table,
                "organizations",
                ["organization_id"],
                ["id"],
                ondelete="CASCADE",
            )
            op.create_index(f"ix_{table}_organization_id", table, ["organization_id"], unique=False)

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        # Existing rows remain NULL and staged; no unsafe organization is invented.
        op.execute("ALTER TABLE organizations ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE organization_memberships ENABLE ROW LEVEL SECURITY")
        op.execute(
            """
            CREATE POLICY organization_select ON organizations
            FOR SELECT USING (
              EXISTS (
                SELECT 1 FROM organization_memberships m
                WHERE m.organization_id = organizations.id
                  AND m.user_id = current_setting('app.user_id', true)
                  AND m.status = 'active'
              )
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_membership_select ON organization_memberships
            FOR SELECT USING (
              organization_id::text = current_setting('app.organization_id', true)
              AND user_id = current_setting('app.user_id', true)
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_membership_manage ON organization_memberships
            FOR ALL USING (
              organization_id::text = current_setting('app.organization_id', true)
            ) WITH CHECK (
              organization_id::text = current_setting('app.organization_id', true)
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_update ON organizations
            FOR UPDATE USING (
              id::text = current_setting('app.organization_id', true)
            ) WITH CHECK (
              id::text = current_setting('app.organization_id', true)
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_delete ON organizations
            FOR DELETE USING (
              id::text = current_setting('app.organization_id', true)
            )
            """
        )

        for table in TENANT_TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
            op.execute(
                f"""
                CREATE POLICY {table}_tenant_isolation ON {table}
                FOR ALL
                USING (organization_id::text = current_setting('app.organization_id', true))
                WITH CHECK (organization_id::text = current_setting('app.organization_id', true))
                """
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in TENANT_TABLES:
            op.execute(f"DROP POLICY IF EXISTS {table}_tenant_isolation ON {table}")
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
        op.execute("DROP POLICY IF EXISTS organization_membership_manage ON organization_memberships")
        op.execute("DROP POLICY IF EXISTS organization_membership_select ON organization_memberships")
        op.execute("DROP POLICY IF EXISTS organization_delete ON organizations")
        op.execute("DROP POLICY IF EXISTS organization_update ON organizations")
        op.execute("DROP POLICY IF EXISTS organization_select ON organizations")
        op.execute("ALTER TABLE organization_memberships DISABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE organizations DISABLE ROW LEVEL SECURITY")

    for table in reversed(TENANT_TABLES):
        if bind.dialect.name == "sqlite":
            with op.batch_alter_table(table) as batch_op:
                batch_op.drop_index(f"ix_{table}_organization_id")
                batch_op.drop_constraint(f"fk_{table}_organization_id", type_="foreignkey")
                batch_op.drop_column("organization_id")
        else:
            op.drop_index(f"ix_{table}_organization_id", table_name=table)
            op.drop_constraint(f"fk_{table}_organization_id", table, type_="foreignkey")
            op.drop_column(table, "organization_id")

    op.drop_index("ix_org_memberships_user_status", table_name="organization_memberships")
    op.drop_index("ix_organization_memberships_organization_id", table_name="organization_memberships")
    op.drop_table("organization_memberships")
    op.drop_table("organizations")
