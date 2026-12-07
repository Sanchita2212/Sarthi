-- Run manually in the dedicated sarthi-2-0-rls-test Supabase SQL editor.
-- This file creates no application data and does not grant SUPERUSER/BYPASSRLS.

CREATE ROLE sarthi_rls_app
  LOGIN
  NOSUPERUSER
  NOBYPASSRLS
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT;

-- Set the password interactively in a protected database administration workflow.
-- Example: ALTER ROLE sarthi_rls_app PASSWORD '<strong-random-password>';

CREATE ROLE sarthi_rls_migration
  LOGIN
  NOSUPERUSER
  NOBYPASSRLS
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT;

-- Set the separate migration password through the Supabase secure workflow.
-- Example: ALTER ROLE sarthi_rls_migration PASSWORD '<strong-random-password>';

-- Migration role: needs to create and alter objects in the disposable project.
GRANT USAGE, CREATE ON SCHEMA public TO sarthi_rls_migration;

-- Application role: no DDL. Table grants are added after migrations.
GRANT USAGE ON SCHEMA public TO sarthi_rls_app;

-- After migrations, grant only the required DML privileges to the app role.
-- Table names must match the migrated tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  organizations,
  organization_memberships,
  communities,
  mobilizers,
  beneficiaries,
  guardians,
  attendance_sessions,
  attendance_records,
  visits,
  feedback,
  follow_ups,
  follow_up_history,
  community_sessions,
  community_session_outcomes,
  recommendations,
  recommendation_reviews,
  audit_events
TO sarthi_rls_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sarthi_rls_app;

-- Verify safety properties.
SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles
WHERE rolname IN ('sarthi_rls_app', 'sarthi_rls_migration');

SELECT r.rolname, g.rolname AS inherited_role
FROM pg_roles r
JOIN pg_auth_members m ON m.member = r.oid
JOIN pg_roles g ON g.oid = m.roleid
WHERE r.rolname IN ('sarthi_rls_app', 'sarthi_rls_migration');
