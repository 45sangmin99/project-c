#!/bin/sh
# Only the new, isolated test database in this Compose project.
psql -v ON_ERROR_STOP=1 -U postgres -d postgres -f /testsql/initialize.sql
psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
SELECT format('ALTER ROLE %I PASSWORD %L',rolname,'integration-only')
FROM pg_roles WHERE rolname LIKE 'sphinx_dev_%'
\gexec
SQL
