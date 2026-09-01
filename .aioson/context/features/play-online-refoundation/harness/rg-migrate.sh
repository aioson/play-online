#!/usr/bin/env bash
# RG-migrate — as migrations aplicam do zero num banco limpo.
#
# Este é o critério que a Phase 1 provou não ser decorativo: o schema declarava
# cinco colunas de `apps` que nenhuma migration criava, e todo painel montado a
# partir das migrations commitadas quebrava com P2022. Um banco descartável é a
# única forma de pegar esse drift.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../../../../.." && pwd)"
cd "$REPO_ROOT" || exit 1

# shellcheck disable=SC1091
set -a; source "$REPO_ROOT/.env"; set +a

SCRATCH_DB="aioson_play_online_rgmigrate"
BASE_URL="${DATABASE_URL%/*}"
SCRATCH_URL="$BASE_URL/$SCRATCH_DB"

cd apps/core

cleanup() {
  DATABASE_URL="$DATABASE_URL" npx prisma db execute --schema prisma/schema.prisma --stdin >/dev/null 2>&1 <<SQL || true
DROP DATABASE IF EXISTS \`$SCRATCH_DB\`;
SQL
}
trap cleanup EXIT

echo "[RG-migrate] recreating scratch database $SCRATCH_DB"
npx prisma db execute --schema prisma/schema.prisma --stdin <<SQL
DROP DATABASE IF EXISTS \`$SCRATCH_DB\`;
CREATE DATABASE \`$SCRATCH_DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
SQL

echo "[RG-migrate] prisma migrate deploy against the empty database"
DATABASE_URL="$SCRATCH_URL" npx prisma migrate deploy

echo "[RG-migrate] every column the client reads must exist"
DATABASE_URL="$SCRATCH_URL" npx prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
SELECT `is_site_app`, `widget_enabled`, `display_order`, `display_icon`, `display_color` FROM `apps` LIMIT 1;
SELECT `totp_secret_encrypted`, `totp_enabled_at` FROM `installations` LIMIT 1;
SELECT `id` FROM `panel_login_attempts` LIMIT 1;
SELECT `id` FROM `panel_recovery_codes` LIMIT 1;
SELECT `app_id` FROM `database_services` LIMIT 1;
SQL

echo "[RG-migrate] OK"
