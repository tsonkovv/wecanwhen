#!/usr/bin/env bash
# Starts a throwaway local Postgres, applies supabase/tests/local/supabase_shim.sql
# and every migration in supabase/migrations, and prints a connection URL.
# Usage: eval "$(scripts/pg-local.sh start)"; npm run test:db; scripts/pg-local.sh stop
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="${WCW_TEST_PGDATA:-${TMPDIR:-/tmp}/wcw-test-pg}"
PORT="${WCW_TEST_PGPORT:-54329}"
BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[ -n "$BIN" ] || BIN="$(dirname "$(command -v initdb)")"
case "${1:-start}" in
  start)
    "$0" stop 2>/dev/null || true
    rm -rf "$DIR"; mkdir -p "$DIR"
    if [ "$(id -u)" = 0 ]; then RUN=(runuser -u postgres --); chown -R postgres "$DIR"; else RUN=(); fi
    "${RUN[@]}" "$BIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
    "${RUN[@]}" "$BIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=127.0.0.1" -l "$DIR/log" -w start >/dev/null
    URL="postgresql://postgres@127.0.0.1:$PORT/postgres"
    psql -q -v ON_ERROR_STOP=1 "$URL" -f "$ROOT/supabase/tests/local/supabase_shim.sql" >/dev/null
    for f in "$ROOT"/supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 "$URL" -f "$f" >/dev/null; done
    echo "export WCW_TEST_DATABASE_URL=$URL"
    ;;
  stop)
    if [ "$(id -u)" = 0 ]; then RUN=(runuser -u postgres --); else RUN=(); fi
    "${RUN[@]}" "$BIN/pg_ctl" -D "$DIR/data" -m fast stop >/dev/null || true
    ;;
esac
