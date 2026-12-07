"""Phase 10E-2B tenant security closure

Revision ID: d7a1c2e4f901
Revises: 6f2c1b3d9a10
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d7a1c2e4f901"
down_revision: Union[str, None] = "6f2c1b3d9a10"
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
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        with op.batch_alter_table("organizations") as batch_op:
            batch_op.drop_constraint("ck_organization_status", type_="check")
            batch_op.create_check_constraint(
                "ck_organization_status",
                "status IN ('active', 'suspended', 'archived')",
            )
        with op.batch_alter_table("mobilizers") as batch_op:
            batch_op.add_column(sa.Column("user_id", sa.String(length=255), nullable=True))
            batch_op.create_unique_constraint("uq_mobilizers_user_id", ["user_id"])
    else:
        op.drop_constraint("ck_organization_status", "organizations", type_="check")
        op.create_check_constraint(
            "ck_organization_status",
            "organizations",
            "status IN ('active', 'suspended', 'archived')",
        )
        op.add_column("mobilizers", sa.Column("user_id", sa.String(length=255), nullable=True))
        op.create_unique_constraint("uq_mobilizers_user_id", "mobilizers", ["user_id"])

    if bind.dialect.name == "postgresql":
        for table in ["organizations", "organization_memberships", *TENANT_TABLES]:
            op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

        # Tenant DML policies remain the same in 10E-2; FORCE prevents
        # table-owner bypass while preserving the application role as RLS subject.
        op.execute(
            """
            CREATE POLICY organization_membership_insert ON organization_memberships
            FOR INSERT WITH CHECK (
              organization_id::text = current_setting('app.organization_id', true)
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_insert ON organizations
            FOR INSERT WITH CHECK (true)
            """
        )
        op.execute(
            """
            CREATE POLICY organization_membership_update ON organization_memberships
            FOR UPDATE USING (
              organization_id::text = current_setting('app.organization_id', true)
            ) WITH CHECK (
              organization_id::text = current_setting('app.organization_id', true)
            )
            """
        )
        op.execute(
            """
            CREATE POLICY organization_membership_delete ON organization_memberships
            FOR DELETE USING (
              organization_id::text = current_setting('app.organization_id', true)
            )
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP POLICY IF EXISTS organization_insert ON organizations")
        op.execute("DROP POLICY IF EXISTS organization_membership_delete ON organization_memberships")
        op.execute("DROP POLICY IF EXISTS organization_membership_update ON organization_memberships")
        op.execute("DROP POLICY IF EXISTS organization_membership_insert ON organization_memberships")
        for table in ["organizations", "organization_memberships", *TENANT_TABLES]:
            op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")

    if bind.dialect.name == "sqlite":
        with op.batch_alter_table("mobilizers") as batch_op:
            batch_op.drop_constraint("uq_mobilizers_user_id", type_="unique")
            batch_op.drop_column("user_id")
        with op.batch_alter_table("organizations") as batch_op:
            batch_op.drop_constraint("ck_organization_status", type_="check")
            batch_op.create_check_constraint(
                "ck_organization_status",
                "status IN ('active', 'suspended')",
            )
    else:
        op.drop_constraint("uq_mobilizers_user_id", "mobilizers", type_="unique")
        op.drop_column("mobilizers", "user_id")
        op.drop_constraint("ck_organization_status", "organizations", type_="check")
        op.create_check_constraint(
            "ck_organization_status",
            "organizations",
            "status IN ('active', 'suspended')",
        )
