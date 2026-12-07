#!/usr/bin/env python3
"""
Read-only PostgreSQL RLS safety preflight.

This script performs SELECT-only catalog checks. It never creates, alters,
truncates or drops database objects, and it never executes DML.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


def getenv_required(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"{name} is required. Set it in the local process environment; "
            "the script refuses DATABASE_URL fallback."
        )
    return value.strip()


def main() -> int:
    try:
        try:
            from dotenv import load_dotenv
            load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)
            load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
        except ImportError:
            pass
        test_url = getenv_required("TEST_POSTGRES_DATABASE_URL")
        project_ref = getenv_required("TEST_POSTGRES_PROJECT_REF")
        main_url = os.getenv("DATABASE_URL")
        if main_url and test_url.strip() == main_url.strip():
            raise RuntimeError(
                "TEST_POSTGRES_DATABASE_URL matches DATABASE_URL; "
                "the RLS test connection must be separate."
            )
        schema = os.getenv("TEST_POSTGRES_SCHEMA", "public").strip()
        if not schema or not schema.replace("_", "").isalnum():
            raise RuntimeError("TEST_POSTGRES_SCHEMA must be a simple identifier.")

        url = make_url(test_url)
        if not url.drivername.startswith("postgresql"):
            raise RuntimeError("TEST_POSTGRES_DATABASE_URL must use PostgreSQL.")
        if "sslmode" in url.query and str(url.query["sslmode"]).lower() in {"disable", "allow", "prefer"}:
            raise RuntimeError("The test connection must require SSL.")

        host = (url.host or "").lower()
        username = url.username or ""
        ref_in_host = project_ref.lower() in host
        ref_in_user = project_ref.lower() in username.lower()
        if not (ref_in_host or ref_in_user) and "localhost" not in host and "127.0.0.1" not in host:
            raise RuntimeError(
                "TEST_POSTGRES_PROJECT_REF does not match the configured test host or username."
            )

        engine = create_engine(test_url, pool_pre_ping=True)
        with engine.connect() as connection:
            row = connection.execute(text(
                "SELECT current_database(), current_user, "
                "current_setting('ssl', true)"
            )).one()
            database_name, current_user, ssl_setting = row

            role_row = connection.execute(text(
                "SELECT rolsuper, rolbypassrls "
                "FROM pg_roles WHERE rolname = current_user"
            )).one()
            role_super, role_bypass = role_row

            inherited_privileged = connection.execute(text(
                """
                WITH RECURSIVE memberships(role_oid, member_oid) AS (
                    SELECT r.oid, m.roleid
                    FROM pg_roles r
                    JOIN pg_auth_members m ON m.member = r.oid
                    WHERE r.rolname = current_user
                    UNION
                    SELECT memberships.member_oid, m.roleid
                    FROM memberships
                    JOIN pg_auth_members m ON m.member = memberships.member_oid
                )
                SELECT count(*) > 0
                FROM memberships
                JOIN pg_roles privileged ON privileged.oid = memberships.member_oid
                WHERE privileged.rolsuper
                   OR privileged.rolbypassrls
                   OR privileged.rolname IN ('supabase_admin', 'postgres', 'supabase_storage_admin')
                """
            )).scalar_one()

            ssl_row = connection.execute(text(
                "SELECT ssl, ssl IS TRUE AS ssl_active "
                "FROM pg_stat_ssl WHERE pid = pg_backend_pid()"
            ))
            ssl_active = ssl_row.scalar() if ssl_row is not None else None

            schema_rows = connection.execute(text(
                """
                SELECT has_schema_privilege(current_user, :schema, 'USAGE') AS usage,
                       has_schema_privilege(current_user, :schema, 'CREATE') AS create_schema
                """
            ), {"schema": schema}).one()
            schema_usage, schema_create = schema_rows

            tenant_tables = [
                "organizations",
                "organization_memberships",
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
            missing_tables = []
            denied_tables = []
            for table_name in tenant_tables:
                exists = connection.execute(text(
                    "SELECT to_regclass(:qualified_name) IS NOT NULL"
                ), {"qualified_name": f"{schema}.{table_name}"}).scalar_one()
                if not exists:
                    missing_tables.append(table_name)
                    continue
                privileges = connection.execute(text(
                    """
                    SELECT has_table_privilege(current_user, :qualified_name, 'SELECT'),
                           has_table_privilege(current_user, :qualified_name, 'INSERT'),
                           has_table_privilege(current_user, :qualified_name, 'UPDATE'),
                           has_table_privilege(current_user, :qualified_name, 'DELETE')
                    """
                ), {"qualified_name": f"{schema}.{table_name}"}).one()
                if not all(privileges):
                    denied_tables.append(table_name)

            missing_sequences = connection.execute(text(
                """
                SELECT coalesce(count(*) FILTER (
                    WHERE NOT has_sequence_privilege(
                        current_user,
                        class_oid,
                        'USAGE'
                    )
                ), 0)
                FROM (
                    SELECT c.oid AS class_oid
                    FROM pg_class c
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = :schema
                      AND c.relkind = 'S'
                ) sequences
                """
            ), {"schema": schema}).scalar_one()

            if role_super:
                raise RuntimeError("The test role is a SUPERUSER; use a restricted role.")
            if role_bypass:
                raise RuntimeError("The test role has BYPASSRLS; use a restricted role.")
            if inherited_privileged:
                raise RuntimeError("The test role inherits a privileged role.")
            if str(current_user).lower() in {"postgres", "supabase_admin", "supabase_storage_admin"}:
                raise RuntimeError("The test role is a privileged project identity.")
            if ssl_setting != "on" and ssl_active is not True:
                raise RuntimeError("SSL is not active on the test connection.")
            if not schema_usage:
                raise RuntimeError(
                    f"The test role lacks USAGE on isolated schema {schema!r}."
                )
            if missing_tables:
                raise RuntimeError(
                    "Required tenant tables are missing or not in TEST_POSTGRES_SCHEMA: "
                    + ", ".join(missing_tables)
                )
            if denied_tables:
                raise RuntimeError(
                    "The test role lacks required DML privileges on: "
                    + ", ".join(denied_tables)
                )
            if missing_sequences:
                raise RuntimeError(
                    "The test role lacks USAGE on one or more test-schema sequences."
                )

            print("PREFLIGHT PASS")
            print(f"database={database_name}")
            print(f"role={current_user}")
            print("role_superuser=false")
            print("role_bypassrls=false")
            print("ssl=true")
            print(f"schema={schema}")
            print(f"schema_usage={str(schema_usage).lower()}")
            print(f"schema_create={str(schema_create).lower()}")
            print(f"tenant_tables_verified={len(tenant_tables)}")
            print(f"tenant_table_dml_grants=all")
            print("tenant_sequences_usage=verified")
            print("ddl_or_dml_executed=false")
        engine.dispose()
        return 0
    except Exception as exc:
        print(f"PREFLIGHT FAIL: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
