#!/usr/bin/env bash
# Runs all migrations and SQL tests on a throwaway local Postgres database.
# Usage: PGHOST=… PGPORT=… PGUSER=postgres scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=wcw_test_$$
psql -q -v ON_ERROR_STOP=1 -d postgres -c "create database $DB" >/dev/null
trap 'psql -q -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
run() { psql -q -X -v ON_ERROR_STOP=1 -d "$DB" -f "$1" 2>&1; }
run supabase/tests/local/supabase_shim.sql >/dev/null
for m in supabase/migrations/*.sql; do run "$m" >/dev/null || { echo "✗ migration failed: $m"; run "$m" | tail -5; exit 1; }; done
echo "✓ migrations applied: $(ls supabase/migrations/*.sql | wc -l)"
status=0
for t in supabase/tests/*.sql; do
  out=$(psql -q -X -d "$DB" -f "$t" 2>&1 || true)
  # The one error is the last line. A failure inside a savepoint is rolled back with it, so the test would still reach its end.
  if grep -q "ALL PASSED" <<<"$out" && [ "$(grep -c "ERROR: " <<<"$out")" = 1 ]; then echo "✓ $(basename "$t"): $(grep -o 'ALL PASSED[^"]*' <<<"$out" | head -1 | cut -c1-80)"
  else echo "✗ $(basename "$t")"; grep -E "ERROR|FAILED" <<<"$out" | head -5; status=1; fi
done
exit $status
