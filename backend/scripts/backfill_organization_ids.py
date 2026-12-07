#!/usr/bin/env python3
"""
Explicit, idempotent organization backfill for existing tenant-owned rows.

Example mapping:
{
  "organizations": {"<existing-org-uuid>": "<existing-org-uuid>"},
  "communities": {"community-id": "<org-uuid>", "mobilizers": {"1": "<org-uuid>"}}
}

The utility never invents an organization. Every NULL tenant record requires an
explicit table-name/id mapping. It reports unmapped, orphaned and cross-tenant
relationships without making an organization_id NOT NULL.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from uuid import UUID

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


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

ID_COLUMNS = {
    "communities": "id",
    "mobilizers": "id",
    "beneficiaries": "id",
    "guardians": "id",
    "attendance_sessions": "id",
    "attendance_records": "id",
    "visits": "id",
    "feedback": "id",
    "follow_ups": "id",
    "follow_up_history": "id",
    "community_sessions": "id",
    "community_session_outcomes": "id",
    "recommendations": "id",
    "recommendation_reviews": "id",
    "audit_events": "id",
}

RELATIONSHIP_CHECKS = [
    ("mobilizers", "community_id", "communities", "id"),
    ("beneficiaries", "community_id", "communities", "id"),
    ("beneficiaries", "mobilizer_id", "mobilizers", "id"),
    ("guardians", "beneficiary_id", "beneficiaries", "id"),
    ("attendance_sessions", "community_id", "communities", "id"),
    ("attendance_sessions", "recorded_by_mobilizer_id", "mobilizers", "id"),
    ("attendance_records", "session_id", "attendance_sessions", "id"),
    ("attendance_records", "beneficiary_id", "beneficiaries", "id"),
    ("visits", "beneficiary_id", "beneficiaries", "id"),
    ("visits", "mobilizer_id", "mobilizers", "id"),
    ("feedback", "community_id", "communities", "id"),
    ("feedback", "beneficiary_id", "beneficiaries", "id"),
    ("feedback", "guardian_id", "guardians", "id"),
    ("feedback", "mobilizer_id", "mobilizers", "id"),
    ("follow_ups", "beneficiary_id", "beneficiaries", "id"),
    ("follow_ups", "guardian_id", "guardians", "id"),
    ("follow_ups", "mobilizer_id", "mobilizers", "id"),
    ("follow_ups", "feedback_id", "feedback", "id"),
    ("follow_up_history", "follow_up_id", "follow_ups", "id"),
    ("community_sessions", "community_id", "communities", "id"),
    ("community_sessions", "mobilizer_id", "mobilizers", "id"),
    ("community_session_outcomes", "session_id", "community_sessions", "id"),
    ("recommendations", "beneficiary_id", "beneficiaries", "id"),
    ("recommendations", "community_id", "communities", "id"),
    ("recommendation_reviews", "recommendation_id", "recommendations", "id"),
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Explicit organization ID backfill")
    parser.add_argument("--database-url", default=None)
    parser.add_argument("--mapping", required=True, type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.dry_run == args.apply:
        parser.error("Choose exactly one: --dry-run or --apply")
    return args


def main() -> int:
    args = parse_args()
    database_url = args.database_url
    if not database_url:
        import os
        database_url = os.getenv("DATABASE_URL")
    if not database_url:
        print("ERROR: DATABASE_URL or --database-url is required", file=sys.stderr)
        return 2

    mapping = json.loads(args.mapping.read_text(encoding="utf-8"))
    engine = create_engine(database_url)

    unmapped: list[dict] = []
    updates: list[dict] = []
    with engine.begin() as connection:
        organization_ids = {
            str(row[0])
            for row in connection.execute(text("SELECT id FROM organizations"))
        }

        for table in TENANT_TABLES:
            id_column = ID_COLUMNS[table]
            table_mapping = mapping.get(table, {})
            if not isinstance(table_mapping, dict):
                print(f"ERROR: Mapping for {table} must be an object", file=sys.stderr)
                return 2

            for record_id in table_mapping:
                organization_id = table_mapping[record_id]
                try:
                    UUID(str(organization_id))
                except ValueError:
                    print(f"ERROR: Invalid organization UUID for {table}.{record_id}", file=sys.stderr)
                    return 2
                if str(organization_id) not in organization_ids:
                    print(f"ERROR: Unknown organization UUID for {table}.{record_id}", file=sys.stderr)
                    return 2

            rows = connection.execute(
                text(f"SELECT {id_column}, organization_id FROM {table}")
            ).all()
            for record_id, existing_organization_id in rows:
                key = str(record_id)
                mapped = table_mapping.get(key)
                if existing_organization_id is not None:
                    if mapped is not None and str(existing_organization_id) != str(mapped):
                        unmapped.append({
                            "table": table,
                            "id": key,
                            "reason": "mapping conflicts with existing organization_id",
                        })
                    continue
                if mapped is None:
                    unmapped.append({
                        "table": table,
                        "id": key,
                        "reason": "NULL organization_id has no explicit mapping",
                    })
                    continue
                updates.append({
                    "table": table,
                    "id_column": id_column,
                    "id": record_id,
                    "organization_id": mapped,
                })

        orphans: list[dict] = []
        cross_tenant: list[dict] = []
        for table, foreign_column, parent_table, parent_id in RELATIONSHIP_CHECKS:
            rows = connection.execute(text(
                f"""
                SELECT t.{foreign_column}, t.organization_id,
                       p.organization_id
                FROM {table} t
                LEFT JOIN {parent_table} p
                  ON p.{parent_id} = t.{foreign_column}
                WHERE t.{foreign_column} IS NOT NULL
                """
            )).all()
            for foreign_id, child_org, parent_org in rows:
                if parent_org is None:
                    orphans.append({
                        "table": table,
                        "foreign_key": foreign_column,
                        "foreign_id": str(foreign_id),
                        "parent_table": parent_table,
                    })
                elif child_org is not None and str(child_org) != str(parent_org):
                    cross_tenant.append({
                        "table": table,
                        "foreign_key": foreign_column,
                        "id": str(foreign_id),
                        "child_organization_id": str(child_org),
                        "parent_organization_id": str(parent_org),
                    })

        if args.apply:
            if unmapped or orphans or cross_tenant:
                print(
                    json.dumps({
                        "mode": "apply",
                        "applied": 0,
                        "unmapped": unmapped,
                        "orphans": orphans,
                        "cross_tenant": cross_tenant,
                    }, indent=2)
                )
                return 1
            applied = 0
            for update in updates:
                result = connection.execute(
                    text(
                        f"UPDATE {update['table']} SET organization_id = :organization_id "
                        f"WHERE {update['id_column']} = :record_id "
                        "AND organization_id IS NULL"
                    ),
                    {
                        "organization_id": update["organization_id"],
                        "record_id": update["id"],
                    },
                )
                applied += result.rowcount
            print(json.dumps({
                "mode": "apply",
                "applied": applied,
                "unmapped": [],
                "orphans": [],
                "cross_tenant": [],
            }, indent=2))
        else:
            print(json.dumps({
                "mode": "dry-run",
                "planned_updates": len(updates),
                "unmapped": unmapped,
                "orphans": orphans,
                "cross_tenant": cross_tenant,
            }, indent=2))

    engine.dispose()
    return 1 if unmapped or orphans or cross_tenant else 0


if __name__ == "__main__":
    raise SystemExit(main())
