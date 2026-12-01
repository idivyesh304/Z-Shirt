#!/usr/bin/env bash
# sindiicat-update: keeps the server in step with SINDIICAT's code. Runs every 2 minutes
# (sindiicat-update.timer). Brings in: shop + team app pages, notification/payment
# functions, new database changes (supabase/apply/*.sql, each applied once), new phone app.
# "--force" redoes the pages and functions even when nothing changed.
set -euo pipefail
APP=/opt/sindiicat; REPO=$APP/repo; STACK=$APP/stack; WEB=/srv/sindiicat; STATE=/var/lib/sindiicat
DOMAIN=sindiicat.dzynlabpvtltd.com; API=api.sindiicat.dzynlabpvtltd.com
exec 9>/run/sindiicat-update.lock; flock -n 9 || exit 0
FORCE="${1:-}"
getenv() { awk -v k="$1" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); exit }' "$STACK/.env"; }
say() { echo "[sindiicat-update] $*"; }

cd "$REPO"
git fetch -q origin main
OLD=$(git rev-parse HEAD); NEW=$(git rev-parse origin/main)
# newest phone-app release, read from git tags (GitHub's API allows only 60 questions an hour per server)
REL=$(git ls-remote --tags --refs origin 'team-app-v*' 2>/dev/null | sed 's#.*/##' | sort -V | tail -1 || true)
[ "$OLD" = "$NEW" ] && [ "$FORCE" != "--force" ] && [ "$REL" = "$(cat "$STATE/apk-tag" 2>/dev/null)" ] && exit 0
CHANGED=$(git diff --name-only "$OLD" "$NEW" || true)
git reset -q --hard origin/main
if ! cmp -s "$REPO/server/update.sh" /usr/local/bin/sindiicat-update; then
  install -m 755 "$REPO/server/update.sh" /usr/local/bin/sindiicat-update; say "update helper refreshed"; exec /usr/local/bin/sindiicat-update --force
fi

# 1. pages: shop at /, team app at /admin/, settings pointed at this server
if [ "$OLD" != "$NEW" ] || [ "$FORCE" = "--force" ]; then
  rsync -a --delete --exclude config.js --exclude app/ "$REPO/web/" "$WEB/"
  sed -e "s|SUPABASE_URL: *'[^']*'|SUPABASE_URL: 'https://$API'|" \
      -e "s|SUPABASE_ANON_KEY: *'[^']*'|SUPABASE_ANON_KEY: '$(getenv ANON_KEY)'|" \
      -e "s|SHOP_URL: *'[^']*'|SHOP_URL: 'https://$DOMAIN/'|" "$REPO/web/config.js" > "$WEB/config.js.new"
  mv "$WEB/config.js.new" "$WEB/config.js"
  # stamp the version on every page so phones and browsers fetch the new screens straight away
  V=$(git rev-parse --short HEAD)
  for h in "$WEB/index.html" "$WEB/admin/index.html"; do
    [ -f "$h" ] && sed -i -E "s#(src|href)=\"([^\":]+\.(js|css))\"#\1=\"\2?v=$V\"#g" "$h"
  done
  chmod -R a+rX "$WEB"
  say "pages updated to $(git rev-parse --short HEAD)"
fi

# 2. notification + payment functions
if [ "$FORCE" = "--force" ] || echo "$CHANGED" | grep -q '^supabase/functions/'; then
  for f in push razorpay; do rsync -a --delete "$REPO/supabase/functions/$f/" "$STACK/volumes/functions/$f/"; done
  [ -n "${SINDIICAT_FIRST:-}" ] || (cd "$STACK" && docker compose restart functions >/dev/null)
  say "functions updated"
fi

# 3. database changes, oldest first, each once; stops at the first one that fails
PW=$(getenv POSTGRES_PASSWORD)
# db: applies changes as "postgres" (same as Supabase's SQL editor); ops: the to-do list, kept by the admin user
db()  { docker exec -i -e PGPASSWORD="$PW" supabase-db psql -h 127.0.0.1 -U postgres       -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
ops() { docker exec    -e PGPASSWORD="$PW" supabase-db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@" </dev/null; }
for f in $(ls "$REPO"/supabase/apply/*.sql 2>/dev/null | sort -V); do
  n=$(basename "$f")
  [ "$(ops -Atc "select 1 from sindiicat_ops.applied where file = '$n'")" = 1 ] && continue
  if db -1 < "$f" > "$STATE/last-sql.log" 2>&1; then
    ops -c "insert into sindiicat_ops.applied(file) values ('$n')"; say "database change applied: $n"
  else say "database change FAILED: $n (see $STATE/last-sql.log)"; FAILED="$n"; break; fi
done
# the API learns about new database functions straight away
ops -c "notify pgrst, 'reload schema'" >/dev/null 2>&1 || true
# approval reminders every 20 minutes (set by the admin user, who owns the timers)
if [ "$(ops -Atc "select 1 from pg_proc where proname = 'remind_pending_approvals'" 2>/dev/null || true)" = 1 ]; then
  ops -c "select cron.schedule('sindiicat-approval-reminders', '*/20 * * * *', 'select public.remind_pending_approvals()')" >/dev/null 2>&1 || say "could not set the reminder timer"
fi
# monthly bills reminder, every morning 9:30 IST
if [ "$(ops -Atc "select 1 from pg_proc where proname = 'remind_monthly_bills'" 2>/dev/null || true)" = 1 ]; then
  ops -c "select cron.schedule('sindiicat-monthly-bills', '0 4 * * *', 'select public.remind_monthly_bills()')" >/dev/null 2>&1 || say "could not set the bills timer"
fi
# public status (no secrets): which database changes are in, and the first line of any failure
mkdir -p "$WEB/app"
LAST=$(ops -Atc "select string_agg(file, ',' order by file) from sindiicat_ops.applied" 2>/dev/null | tr ',' '\n' | sort -V | tail -3 | paste -sd, - || true)
ERR=""; [ -n "${FAILED:-}" ] && ERR=$(grep -m1 -o 'ERROR: .*' "$STATE/last-sql.log" | head -c 200 | tr -d '"\\' || true)
printf '{"code": "%s", "latest_db_changes": "%s", "failed": "%s", "error": "%s", "at": "%s"}\n' \
  "$(git rev-parse --short HEAD)" "$LAST" "${FAILED:-}" "$ERR" "$(date -Is)" > "$WEB/app/status.json"
chmod a+r "$WEB/app/status.json"

# 4. phone app download
if [ -n "$REL" ] && [ "$REL" != "$(cat "$STATE/apk-tag" 2>/dev/null)" ]; then
  mkdir -p "$WEB/app"
  if curl -fsSL "https://github.com/idivyesh304/Z-Shirt/releases/download/$REL/SINDIICAT-Team.apk" -o "$WEB/app/SINDIICAT-Team.apk.new"; then
    mv "$WEB/app/SINDIICAT-Team.apk.new" "$WEB/app/SINDIICAT-Team.apk"; echo "$REL" > "$STATE/apk-tag"; chmod -R a+rX "$WEB/app"
    say "phone app $REL ready"
  fi
fi
# tells installed phone apps which app build is newest (they offer the new install only when the app shell itself changed)
if [ -n "$REL" ] && [ -d "$WEB/app" ]; then echo "{\"build\": ${REL##*.}}" > "$WEB/app/version.json"; chmod a+r "$WEB/app/version.json"; fi
