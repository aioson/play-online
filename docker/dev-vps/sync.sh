#!/usr/bin/env bash
# Iteração rápida: leva a árvore de trabalho (inclusive o que não está
# commitado) para dentro do VPS, rebuilda e reinicia os serviços.
#
#   docker compose exec vps vps-sync             # tudo
#   docker compose exec vps vps-sync core        # só apps/core
#   docker compose exec vps vps-sync panel       # só apps/panel
#
# O caminho normal — `vps-provision` — instala o HEAD **commitado** via
# install.sh, que é o que um cliente recebe. Este atalho existe para o ciclo
# editar→ver, não para validar release: o que ele instala pode não estar em
# commit nenhum.

set -euo pipefail

log()  { printf '\033[1;36m[sync]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[sync]\033[0m ERRO: %s\n' "$*" >&2; exit 1; }

REPO_MOUNT="${REPO_MOUNT:-/mnt/repo}"
SRC="${SRC:-/opt/aioson/play-online-src}"
USER_NAME="${USER_NAME:-aioson}"
TARGET="${1:-all}"

[[ -d "$SRC" ]] || fail "$SRC não existe — rode 'vps-provision' primeiro"
ROOT="${ROOT:-/opt/aioson/play-online}"
if [[ -f "$ROOT/.env" ]]; then
  [[ -f "$ROOT/.runtime-control/state.json" && "$(stat -c %u "$ROOT/.runtime-control/state.json")" == 0 ]] \
    || fail 'first isolated upgrade requires install.sh with a fresh trusted source; sync preserves development dependencies'
  # Source arrives from the operator's read-only worktree, outside the old
  # service groups. The same frozen admission used by install.sh runs first.
  node "$REPO_MOUNT/scripts/app-runtime/upgrade.cjs" native --root "$ROOT" --source "$SRC" --service-user "$USER_NAME" \
    || fail 'isolation admission pending; source was not synchronized'
fi

log "copiando $REPO_MOUNT → $SRC"
# --delete só dentro do que é rastreado: node_modules, dist e .next do VPS são
# artefatos Linux dele e não podem ser sobrescritos pelo que veio de fora.
rsync -a --delete \
  --exclude '.git' \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude '.next' \
  --exclude '.local-runtime' \
  --exclude '.aioson' \
  --exclude '.env' \
  --exclude '.env.local' \
  --exclude '.env.production' \
  "$REPO_MOUNT/" "$SRC/"
chown -R "$USER_NAME:$USER_NAME" "$SRC"
chmod -R o-w "$SRC"
find "$SRC" -type f -name '.env*' ! -name '.env.example' -exec chmod 0600 {} +

as_user() { sudo -u "$USER_NAME" env HOME="$ROOT/.platform-home" bash --noprofile --norc -c "cd '$SRC' && $1"; }

# `output: 'standalone'` do Next produz um server.js que serve só o que está ao
# lado dele: `.next/static` e `public/` ficam fora do bundle e precisam ser
# copiados. `scripts/install.sh` (o caminho do cliente) já faz isso em
# `copy_next_standalone_assets`; este atalho não fazia, então todo `vps-sync
# panel` devolvia o painel servindo HTML sem uma linha de CSS — 404 em
# `/_next/static/css/*` — parecendo bug de aplicação.
copy_standalone_assets() {
  local app="$1"
  local base="$SRC/apps/$app"
  local standalone="$base/.next/standalone/apps/$app"
  [[ -d "$standalone" ]] || return 0
  if [[ -d "$base/.next/static" ]]; then
    rm -rf "$standalone/.next/static"
    cp -r "$base/.next/static" "$standalone/.next/static"
  fi
  if [[ -d "$base/public" ]]; then
    rm -rf "$standalone/public"
    cp -r "$base/public" "$standalone/public"
  fi
  chown -R "$USER_NAME:$USER_NAME" "$standalone"
  log "  $app: assets estáticos copiados para o bundle standalone"
}

# O `.tsbuildinfo` que veio no rsync descreve um estado que o tsc considera
# atual, então ele sai 0 sem emitir nada e o VPS segue rodando o build da
# véspera — sem erro nenhum no log.
drop_stale_build_state() {
  local pkg="$1"
  rm -f "$SRC/apps/$pkg/tsconfig.tsbuildinfo"
}

# O cliente Prisma segue o motor do painel: num Play em PostgreSQL
# (install.sh --db postgres) ele sai do schema.postgresql.prisma.
PRISMA_GENERATE=prisma:generate
grep -q '^DATABASE_URL=.\?postgres' "${ROOT:-/opt/aioson/play-online}/.env" 2>/dev/null && PRISMA_GENERATE=prisma:generate:postgres

case "$TARGET" in
  all)
    log 'pnpm install + build (workspace)'
    drop_stale_build_state shared
    drop_stale_build_state core
    as_user 'pnpm install --frozen-lockfile --silent'
    as_user "pnpm --filter @aioson-play-online/core $PRISMA_GENERATE"
    as_user 'pnpm build'
    copy_standalone_assets panel
    copy_standalone_assets portal
    services='aioson-play-online aioson-panel aioson-portal'
    ;;
  core)
    log 'build de core (+ shared, que ele consome)'
    drop_stale_build_state shared
    drop_stale_build_state core
    as_user 'pnpm --filter @aioson-play-online/shared build'
    as_user "pnpm --filter @aioson-play-online/core $PRISMA_GENERATE"
    as_user 'pnpm --filter @aioson-play-online/core build'
    services='aioson-play-online'
    ;;
  panel)
    log 'build do painel'
    as_user 'pnpm --filter @aioson-play-online/panel build'
    copy_standalone_assets panel
    services='aioson-panel'
    ;;
  portal)
    log 'build do portal'
    as_user 'pnpm --filter @aioson-play-online/portal build'
    copy_standalone_assets portal
    services='aioson-portal'
    ;;
  *)
    fail "alvo desconhecido: $TARGET (use: all | core | panel | portal)"
    ;;
esac

log "reiniciando: $services"
install -d -m 0755 -o root -g root /usr/local/lib/aioson/app-runtime
install -m 0644 -o root -g root "$REPO_MOUNT"/scripts/app-runtime/*.cjs /usr/local/lib/aioson/app-runtime/
node /usr/local/lib/aioson/app-runtime/broker.cjs --initialize --root "$ROOT" --source "$SRC" --service-user "$USER_NAME"
install -m 0644 "$SRC/scripts/systemd/aioson-app-runtime.service" /etc/systemd/system/
systemctl daemon-reload
systemctl restart aioson-app-runtime.service
# shellcheck disable=SC2086
systemctl restart $services

sleep 2
# shellcheck disable=SC2086
systemctl --no-pager --lines=0 status $services | grep -E 'â—|●|Active:' || true

log 'pronto'
