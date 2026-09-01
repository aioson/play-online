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
  "$REPO_MOUNT/" "$SRC/"
chown -R "$USER_NAME:$USER_NAME" "$SRC"

as_user() { sudo -u "$USER_NAME" bash -lc "cd '$SRC' && $1"; }

case "$TARGET" in
  all)
    log 'pnpm install + build (workspace)'
    as_user 'pnpm install --frozen-lockfile --silent'
    as_user 'pnpm --filter @aioson-play-online/core prisma:generate'
    as_user 'pnpm build'
    services='aioson-play-online aioson-panel aioson-portal'
    ;;
  core)
    log 'build de core (+ shared, que ele consome)'
    as_user 'pnpm --filter @aioson-play-online/shared build'
    as_user 'pnpm --filter @aioson-play-online/core prisma:generate'
    as_user 'pnpm --filter @aioson-play-online/core build'
    services='aioson-play-online'
    ;;
  panel)
    log 'build do painel'
    as_user 'pnpm --filter @aioson-play-online/panel build'
    services='aioson-panel'
    ;;
  portal)
    log 'build do portal'
    as_user 'pnpm --filter @aioson-play-online/portal build'
    services='aioson-portal'
    ;;
  *)
    fail "alvo desconhecido: $TARGET (use: all | core | panel | portal)"
    ;;
esac

log "reiniciando: $services"
# shellcheck disable=SC2086
systemctl restart $services

sleep 2
# shellcheck disable=SC2086
systemctl --no-pager --lines=0 status $services | grep -E 'â—|●|Active:' || true

log 'pronto'
