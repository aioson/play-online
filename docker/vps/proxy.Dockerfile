# AIOSON Play Online — the proxy of a VPS (play-desktop-vps-bridge).
#
# The same custom Caddy as the operator binary (`scripts/caddy-build/build.sh`,
# plugins pinned in VERSIONS.txt), with the admin API on the Unix socket of
# `scripts/caddy.json.stub`. State lives in /data (a named volume): the
# certificates under /data/caddy, which the core reads read-only, and the
# autosaved routes under /data/config, so a restart keeps every route.
#
#   docker build -f docker/vps/proxy.Dockerfile -t play-online-proxy .

# Where the official base images come from: Docker Hub, or a mirror of it
# (`build-release.mjs --app-images-from`; the bench uses mirror.gcr.io so
# Docker Hub's anonymous limit never stops a build).
ARG BASE_REGISTRY=docker.io/library
FROM ${BASE_REGISTRY}/golang:1.22.5-bookworm AS build
WORKDIR /src
COPY scripts/caddy-build scripts/caddy-build
RUN bash scripts/caddy-build/build.sh --skip-go-install --output /out

FROM ${BASE_REGISTRY}/debian:bookworm-slim
RUN apt-get update -qq && apt-get install -y --no-install-recommends ca-certificates tini && rm -rf /var/lib/apt/lists/*
COPY --from=build /out/caddy-linux-amd64 /usr/local/bin/caddy
COPY scripts/caddy.json.stub /etc/caddy/caddy.json
ENV XDG_DATA_HOME=/data XDG_CONFIG_HOME=/data/config
LABEL org.opencontainers.image.title="AIOSON Play Online — proxy" org.opencontainers.image.licenses="AGPL-3.0-only"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["caddy", "run", "--resume", "--config", "/etc/caddy/caddy.json"]
