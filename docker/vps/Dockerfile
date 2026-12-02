# AIOSON Play Online — the images of a VPS of the person (play-desktop-vps-bridge,
# CAP-pdvb-release, CAP-pdvb-engine).
#
# The application targets share dependencies and build the code they serve:
#
#   core   the internal API (`serve`), the Play API (`play-api`) and the
#          platform migrations (`migrate`), with the Docker CLI the core drives
#          the engine through;
#   panel  the Next standalone server, bound by the installer to 127.0.0.1:3003;
#   portal the portal's Next standalone server on 127.0.0.1:3100, started by
#          the core only when the person chooses its address (AC-pdvb-37).
#
#   docker build -f docker/vps/Dockerfile --target core   -t play-online-core   .
#   docker build -f docker/vps/Dockerfile --target panel  -t play-online-panel  .
#   docker build -f docker/vps/Dockerfile --target portal -t play-online-portal .
#
# The hosting mode keeps `docker/release/Dockerfile` (PM2 inside, F18). These
# images run no PM2 (RULE-pdvb-18).

# Where the official base images come from: Docker Hub, or a mirror of it
# (`build-release.mjs --app-images-from`; the bench uses mirror.gcr.io so
# Docker Hub's anonymous limit never stops a build).
ARG BASE_REGISTRY=docker.io/library
FROM ${BASE_REGISTRY}/docker:28-cli AS dockercli

FROM ${BASE_REGISTRY}/node:22-bookworm AS builder
# Same absolute path as at runtime: pnpm links node_modules by symlink, and a
# moved tree would leave every link pointing nowhere.
WORKDIR /opt/aioson/play-online-src
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/core/package.json       apps/core/package.json
COPY apps/panel/package.json      apps/panel/package.json
COPY apps/portal/package.json     apps/portal/package.json
COPY apps/hosting/package.json    apps/hosting/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json ./
COPY packages packages
COPY apps/core apps/core

# `prisma generate` validates the datasource block; nothing here connects.
ENV DATABASE_URL=mysql://placeholder:placeholder@127.0.0.1:3306/placeholder \
    NODE_OPTIONS=--max-old-space-size=1536
RUN pnpm --filter @aioson-play-online/shared build \
 && pnpm --filter @aioson-play-online/core prisma:generate \
 && pnpm --filter @aioson-play-online/core build

# The standalone server serves only what sits beside it: static assets and
# public/ are a copy step of the deploy, done here so a missing one fails the
# build, not the install.
FROM builder AS panel-builder
COPY apps/panel apps/panel
RUN pnpm --filter @aioson-play-online/panel build
RUN set -eu; \
    standalone=apps/panel/.next/standalone/apps/panel; \
    test -f "$standalone/server.js"; \
    rm -rf "$standalone/.next/static" "$standalone/public"; \
    cp -r apps/panel/.next/static "$standalone/.next/static"; \
    if [ -d apps/panel/public ]; then cp -r apps/panel/public "$standalone/public"; fi; \
    rm -rf apps/core/.next/cache apps/panel/.next/cache

# The portal builds apart: the core and panel images never wait for it.
FROM builder AS portal-builder
COPY apps/portal apps/portal
COPY apps/panel/lib/skins.ts apps/panel/lib/skins.ts
RUN set -eu; \
    pnpm --filter @aioson-play-online/portal build; \
    standalone=apps/portal/.next/standalone/apps/portal; \
    test -f "$standalone/server.js"; \
    rm -rf "$standalone/.next/static" "$standalone/public"; \
    cp -r apps/portal/.next/static "$standalone/.next/static"; \
    if [ -d apps/portal/public ]; then cp -r apps/portal/public "$standalone/public"; fi; \
    rm -rf apps/portal/.next/cache

FROM ${BASE_REGISTRY}/node:22-bookworm-slim AS runtime
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 NODE_ENV=production
# curl for the health checks, the database clients for the dumps before a
# removal (RULE-bgr-08), tini as PID 1 so signals reach node.
RUN apt-get update -qq \
 && apt-get install -y --no-install-recommends ca-certificates curl openssl tini mariadb-client postgresql-client \
 && rm -rf /var/lib/apt/lists/*
COPY --from=builder /opt/aioson/play-online-src /opt/aioson/play-online-src
COPY LICENSE /opt/aioson/play-online-src/LICENSE
ARG PLAY_RELEASE_VERSION=0.0.0-dev
ARG PLAY_RELEASE_REVISION=unknown
ENV PLAY_RELEASE_VERSION=${PLAY_RELEASE_VERSION} \
    AIOSON_PLAY_ONLINE_ROOT=/opt/aioson/play-online
LABEL org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="https://github.com/aioson/play-online" \
      org.opencontainers.image.version="${PLAY_RELEASE_VERSION}" \
      org.opencontainers.image.revision="${PLAY_RELEASE_REVISION}"

FROM runtime AS core
RUN apt-get update -qq \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/* \
   /opt/aioson/play-online-src/apps/core/node_modules/pm2 \
   /opt/aioson/play-online-src/apps/core/node_modules/.bin/pm2* \
   /opt/aioson/play-online-src/node_modules/.pnpm/node_modules/pm2 \
   /opt/aioson/play-online-src/node_modules/.pnpm/pm2@*/node_modules/pm2
# The CLI only: the daemon is the host's, reached through the socket the
# installer mounts into this container and no other.
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
# play-desktop-vps-bridge (CAP-pdvb-app-image): the apps' images are built by
# BuildKit, which the CLI reaches through the buildx plugin.
COPY --from=dockercli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
# The image lock of this release (`build-release.mjs`): the app base images
# and the databases by digest. A development build has an empty lock.
ARG IMAGE_LOCK_JSON={"schema":1,"images":{}}
RUN mkdir -p /opt/aioson && printf '%s\n' "$IMAGE_LOCK_JSON" > /opt/aioson/image-lock.json
COPY docker/vps/core-entrypoint.sh /usr/local/bin/aioson-core
RUN chmod 0755 /usr/local/bin/aioson-core
LABEL org.opencontainers.image.title="AIOSON Play Online — core"
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/aioson-core"]
CMD ["serve"]

FROM runtime AS panel
COPY --from=panel-builder /opt/aioson/play-online-src/apps/panel/.next/standalone /opt/aioson/play-online-src/apps/panel/.next/standalone
WORKDIR /opt/aioson/play-online-src/apps/panel/.next/standalone/apps/panel
ENV HOSTNAME=127.0.0.1 PORT=3003
LABEL org.opencontainers.image.title="AIOSON Play Online — panel"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]

# Only the standalone server: no database client CLI, no Docker CLI.
FROM ${BASE_REGISTRY}/node:22-bookworm-slim AS portal
ENV NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3100
# openssl: the Prisma engine the portal reads the platform's apps with.
RUN apt-get update -qq && apt-get install -y --no-install-recommends ca-certificates openssl tini && rm -rf /var/lib/apt/lists/*
COPY --from=portal-builder /opt/aioson/play-online-src/apps/portal/.next/standalone /opt/aioson/portal
COPY LICENSE /opt/aioson/portal/LICENSE
ARG PLAY_RELEASE_VERSION=0.0.0-dev
ARG PLAY_RELEASE_REVISION=unknown
LABEL org.opencontainers.image.title="AIOSON Play Online — portal" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="https://github.com/aioson/play-online" \
      org.opencontainers.image.version="${PLAY_RELEASE_VERSION}" \
      org.opencontainers.image.revision="${PLAY_RELEASE_REVISION}"
WORKDIR /opt/aioson/portal/apps/portal
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
