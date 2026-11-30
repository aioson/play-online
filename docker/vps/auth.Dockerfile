# AIOSON Play Online — the bundled Auth of a VPS (play-desktop-vps-bridge,
# CAP-pdvb-release). Built from the code of `aioson/auth`, the context of this
# build (not this repository):
#
#   docker build -f docker/vps/auth.Dockerfile --build-context vps=docker/vps \
#     -t play-online-auth <auth checkout>
#
# The same recipe the PM2 installer runs on the server today (`build_auth`,
# `setup_auth_prisma` in scripts/install.sh), done once in CI instead. The
# container only starts when the person chooses the Auth address (F8,
# RULE-pdvb-15), so a VPS with no embedded login never runs it.

# Where the official base images come from: Docker Hub, or a mirror of it
# (`build-release.mjs --app-images-from`; the bench uses mirror.gcr.io so
# Docker Hub's anonymous limit never stops a build).
ARG BASE_REGISTRY=docker.io/library
FROM ${BASE_REGISTRY}/node:22-bookworm AS build
WORKDIR /opt/aioson/auth-service
COPY . .
# The template is concatenated with the provider fragment at start, so the
# generated schema follows the database of the VPS; CR from a Windows checkout
# would make that swap skip silently.
#
# `db:generate` writes one client per provider under src/generated and puts
# the default schema back without generating `@prisma/client`; the server code
# is typed against `@prisma/client`, so it is generated before `tsc`. (The PM2
# installer ran `npm run build ... || true` and generated it afterwards.) A
# failing build fails the image.
RUN find prisma -name '*.prisma' -exec sed -i 's/\r$//' {} + \
 && npm ci --silent \
 && npm run db:generate \
 && npx prisma generate \
 && npm run build:server \
 && npm run build:client

FROM ${BASE_REGISTRY}/node:22-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update -qq && apt-get install -y --no-install-recommends ca-certificates curl openssl tini && rm -rf /var/lib/apt/lists/*
COPY --from=build /opt/aioson/auth-service /opt/aioson/auth-service
# The Auth listens on every interface when it is given only a port. On a VPS
# the platform containers share the host network and bind the loopback
# (RULE-pdvb-01): this preload binds a port-only listen to LISTEN_HOST, so the
# proxy stays the one listener on the internet. Without LISTEN_HOST it does
# nothing. The file (`docker/vps/loopback-listen.cjs`) comes from the `vps`
# build context, because the main context of this build is the Auth's code.
COPY --from=vps loopback-listen.cjs /opt/aioson/loopback-listen.cjs
ENV NODE_OPTIONS=--require=/opt/aioson/loopback-listen.cjs
WORKDIR /opt/aioson/auth-service
LABEL org.opencontainers.image.title="AIOSON Play Online — Auth" org.opencontainers.image.source="https://github.com/aioson/auth"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["sh", "-c", "npm run db:build-schema >/dev/null && npx prisma generate >/dev/null && (npx prisma migrate deploy || npx prisma db push --skip-generate) && exec node dist/server/server.js"]
