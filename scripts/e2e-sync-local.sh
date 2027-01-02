#!/usr/bin/env bash
# Two-phone e2e (e2e/sync.cjs: sync + invite, e2e/costs-two.cjs: costs, WCW-217, e2e/budget-two.cjs: categories and
# spend goals, WCW-227, e2e/drop-two.cjs: WCW-259, e2e/low-two.cjs: WCW-260, e2e/day-two.cjs: WCW-261) against a LOCAL Supabase stack (WCW-009).
# Never touches the live project. Needs Docker. Applies every migration in supabase/migrations,
# makes two fictional password users, builds the site against the local stack, serves it and
# runs the test. Leaves the stack running for re-runs; stop it with `npx supabase stop`.
#   bash scripts/e2e-sync-local.sh [sync] [costs-two] [budget-two] [drop-two] [low-two] [day-two]     (default: all six)
set -euo pipefail
cd "$(dirname "$0")/.."

SB="npx --yes supabase@3.6.0"
EXCLUDE="studio,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta"
if ! $SB status >/dev/null 2>&1; then
  $SB start -x "$EXCLUDE"
else
  $SB db reset # fresh schema from the migrations on this branch
fi
eval "$($SB status -o env | sed 's/^/export SB_/')"
API="$SB_API_URL"; PUB="$SB_PUBLISHABLE_KEY"; SECRET="$SB_SERVICE_ROLE_KEY"

# Fresh fictional test users for each test (no real people or data): the spaces one of them leaves behind
# would use up the two shared spaces Free has room for.
PASS="local-only-$RANDOM$RANDOM"
fresh_users() {
  PGOPTIONS="-c client_min_messages=warning" PGPASSWORD=postgres psql -q -h 127.0.0.1 -p 54322 -U postgres postgres -c "
    do \$\$ declare r record; begin
      for r in select tablename from pg_tables where schemaname = 'public' loop
        execute format('truncate public.%I cascade', r.tablename);
      end loop;
    end \$\$;
    delete from auth.users where email like 'e2e-%@example.test';" >/dev/null
  for u in alex sam; do
    curl -sf -o /dev/null -X POST "$API/auth/v1/admin/users" -H "apikey: $SECRET" -H "Authorization: Bearer $SECRET" \
      -H 'content-type: application/json' -d "{\"email\":\"e2e-$u@example.test\",\"password\":\"$PASS\",\"email_confirm\":true}"
  done
}

# Pro shows as on (display only: the server still checks what a space may do), as the budget is part of it.
NEXT_PUBLIC_DROP_IT_IN=beta NEXT_PUBLIC_LOW_BATTERY=beta NEXT_PUBLIC_TOGETHER_SCORE=beta NEXT_PUBLIC_WEEK_PICTURE=beta NEXT_PUBLIC_PRO_PREVIEW=1 NEXT_PUBLIC_COSTS_TOGETHER=beta NEXT_PUBLIC_SUPABASE_URL="$API" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUB" npm run build:release >/dev/null
node scripts/serve-static.mjs out 3100 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1

# Local stack and site are on localhost: keep any HTTPS proxy out of the way.
FAILED=""
for t in ${@:-sync costs-two budget-two drop-two low-two day-two}; do
  fresh_users
  echo; echo "▶ e2e/$t.cjs"
  FROM=$SECONDS
  # All of them, so that one red walk doesn't hide the next.
  env -u HTTPS_PROXY -u https_proxy -u HTTP_PROXY -u http_proxy \
    BASE_URL=http://localhost:3100 SB_URL="$API" SB_KEY="$PUB" \
    E2E_A=e2e-alex@example.test E2E_B=e2e-sam@example.test E2E_PASSWORD="$PASS" \
    node "e2e/$t.cjs" || FAILED="$FAILED $t"
  echo "  e2e/$t.cjs: $((SECONDS - FROM)) s"
done
if [ -n "$FAILED" ]; then echo; echo "✗ two-phone walks failed:$FAILED"; exit 1; fi
echo; echo "✓ two-phone walks passed"
