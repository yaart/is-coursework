#!/usr/bin/env bash
# Run the stage-2 SQL tests on a disposable PostgreSQL database.
#
# Requirements:
#   - psql with permission to CREATE/DROP DATABASE;
#   - the btree_gist extension (postgresql-contrib).
#
# Environment:
#   PSQL          psql command or wrapper (default: psql)
#   PGHOST, PGPORT, PGUSER, PGPASSWORD  standard libpq variables
#   CHECK_DB      base name for the disposable database
#   DB_CONTAINER  copy SQL files into this container (podman/docker)
#   CONTAINER_RUNTIME  podman (default) or docker
#
# The database is dropped on exit, including after a failed test.
set -euo pipefail

psql_cmd=${PSQL:-psql}
base=${CHECK_DB:-clinic_check_stage2}
suffix="$$"
db="${base}_${suffix}"
admin_db=${PGDATABASE_ADMIN:-postgres}
stage2_sql=db/stage2/sql
stage2_tests=db/stage2/tests
host_tests=db/stage2/tests

if [[ -n "${DB_CONTAINER:-}" ]]; then
  runtime=${CONTAINER_RUNTIME:-}
  if [[ -z "$runtime" ]]; then
    if command -v podman >/dev/null 2>&1; then runtime=podman; else runtime=docker; fi
  fi
  copy_root="/tmp/clinic-check-${suffix}"
  "$runtime" exec "$DB_CONTAINER" rm -rf "$copy_root"
  "$runtime" exec "$DB_CONTAINER" mkdir -p "$copy_root"
  "$runtime" cp db/stage2 "$DB_CONTAINER:$copy_root/"
  stage2_sql="$copy_root/stage2/sql"
  stage2_tests="$copy_root/stage2/tests"
fi

run_on() {
  local target=$1
  shift
  PGDATABASE="$target" "$psql_cmd" -X -v ON_ERROR_STOP=1 "$@"
}

cleanup() {
  run_on "$admin_db" -q -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" >/dev/null 2>&1 || true
  if [[ -n "${DB_CONTAINER:-}" ]]; then
    "$runtime" exec "$DB_CONTAINER" rm -rf "$copy_root" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "Creating disposable database: $db"
run_on "$admin_db" -q -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" >/dev/null 2>&1 || true
run_on "$admin_db" -q -c "CREATE DATABASE \"$db\" ENCODING 'UTF8' TEMPLATE template0"

echo "Installing stage-2 schema and seed"
run_on "$db" -q -f "$stage2_sql/install.sql"
run_on "$db" -q -f "$stage2_sql/05_seed.sql"

echo "integrity.sql"
run_on "$db" -q -f "$stage2_tests/integrity.sql"
echo "lifecycle.sql"
run_on "$db" -q -f "$stage2_tests/lifecycle.sql"

echo "concurrency.py (mutates the disposable database)"
PGDATABASE="$db" PSQL="$psql_cmd" python3 "$host_tests/concurrency.py"

echo "Stage-2 database checks passed on $db"
