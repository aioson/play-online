#!/bin/sh
# The commands of the core image (play-desktop-vps-bridge). The installer runs
# `migrate` once in a throwaway container, then `serve` and `play-api` as the
# two long-lived platform containers.
set -eu
cd /opt/aioson/play-online-src/apps/core
case "${1:-serve}" in
  serve) exec node dist/api/server-boot.js ;;
  play-api) exec node dist/play-api/server-boot.js ;;
  migrate)
    case "${DATABASE_PROVIDER:-mysql}" in
      mysql) exec node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma ;;
      postgresql)
        node scripts/gen-postgres-schema.mjs
        exec node scripts/migrate-deploy-postgres.mjs ;;
      *) echo "aioson-core: DATABASE_PROVIDER must be mysql or postgresql" >&2; exit 2 ;;
    esac ;;
  *) exec "$@" ;;
esac
