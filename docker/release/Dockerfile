# AIOSON Play Online — release image (CAP-cloud-release-artifact, AC-cloud-08).
#
# Uma tag do repositório vira esta imagem, e a mesma imagem serve os dois modos
# de operação (RULE-cloud-03): quem hospeda sozinho a sobe com um banco ao lado,
# e o modo hospedagem da Fase 4 provisiona uma instância por cliente a partir
# dela. Nada aqui sabe que o modo hospedagem existe.
#
# O que a imagem é, em uma frase: o mesmo layout que `scripts/install.sh` deixa
# num VPS — `/opt/aioson/play-online-src` com o código construído e
# `/opt/aioson/play-online` com o runtime — só que construído uma vez, no CI,
# em vez de construído no destino a cada instalação.
#
# O layout é preservado de propósito. `apps/core/src/cli/config.ts` resolve o
# root em `/opt/aioson/play-online`, `server-boot.ts` procura o `.env` lá, e os
# ecosystems que o core gera para os apps instalados apontam para
# `<root>/apps/<slug>`. Mudar os caminhos aqui exigiria mudar o produto — que é
# exatamente o que uma imagem de release não pode fazer.
#
# Build:
#   docker build -f docker/release/Dockerfile \
#     --build-arg PLAY_RELEASE_VERSION=v0.1.0-rc.1 -t play-online:v0.1.0-rc.1 .
#
# O contexto é a raiz do repositório (o build precisa do workspace inteiro); o
# que fica de fora está em `docker/release/Dockerfile.dockerignore`.

# ---------------------------------------------------------------------------
# Stage 1 — build do workspace
# ---------------------------------------------------------------------------
# Imagem completa (não `-slim`): `pnpm install` compila dependências nativas e
# precisa do toolchain que a slim não traz.
FROM node:22-bookworm AS builder

# Mesmo caminho absoluto do runtime. Não é estética: o pnpm liga
# `node_modules/<pkg>` ao conteúdo real em `node_modules/.pnpm/...` por
# **symlink**, e symlink guarda caminho, não inode. Construir em `/build` e
# copiar para `/opt/...` deixaria cada link apontando para um diretório que não
# existe mais, e o painel subiria sem achar o próprio React.
WORKDIR /opt/aioson/play-online-src

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# Manifests primeiro: enquanto nenhum deles mudar, a camada de instalação é
# reaproveitada e o build de uma tag nova custa só o compile.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/core/package.json       apps/core/package.json
COPY apps/panel/package.json      apps/panel/package.json
COPY apps/portal/package.json     apps/portal/package.json
COPY apps/hosting/package.json    apps/hosting/package.json
COPY packages/shared/package.json packages/shared/package.json

RUN pnpm install --frozen-lockfile

# Só o que o build lê. Um `COPY . .` seria mais curto e custaria caro: qualquer
# mexida no entrypoint ou no ecosystem — arquivos que só o estágio de runtime
# consome — invalidaria a camada e refaria `pnpm build` inteiro, no laptop e no
# CI. `scripts/` entra porque o entrypoint lê o `caddy.json.stub` de dentro da
# árvore construída, em tempo de execução.
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps

# `prisma generate` valida o bloco datasource, então a variável precisa existir
# — não precisa apontar para banco nenhum, e nada aqui conecta. Mesmo valor de
# fachada que `.github/workflows/ci.yml` usa no job de typecheck.
ENV DATABASE_URL=mysql://placeholder:placeholder@127.0.0.1:3306/placeholder

# O cliente do diretório de tenants (`apps/hosting`) é gerado num caminho
# próprio do workspace; sem ele `pnpm build` compila o `server-boot` do modo
# hospedagem contra um import inexistente.
ENV npm_config_workspace_concurrency=1 \
    CIRCLE_NODE_TOTAL=2 \
    NODE_OPTIONS=--max-old-space-size=1536
RUN pnpm --filter @aioson-play-online/core prisma:generate \
 && pnpm --filter @aioson-play-online/hosting prisma:generate \
 && pnpm build

# Runtime helpers do not affect TypeScript or Next compilation. Keeping their
# copy after build avoids refetching fonts for a broker-only correction.
COPY scripts scripts

# `output: 'standalone'` do Next produz um server.js que serve apenas o que está
# ao lado dele: `.next/static` e `public/` continuam fora do bundle, e o Next
# documenta essa cópia como passo do deploy — não como algo que o build faça.
# Sem ela painel e portal respondem 404 em todo `/_next/static/*` e a interface
# chega sem estilo nenhum.
#
# No instalador isso é um passo em tempo de execução que já regrediu uma vez
# (`copy_next_standalone_assets`). Aqui é parte da imagem: quando falha, falha o
# build da release — não a instalação do cliente.
RUN set -eu; \
    for app in panel portal; do \
      standalone="apps/$app/.next/standalone/apps/$app"; \
      test -d "$standalone" || { echo "standalone bundle missing for $app"; exit 1; }; \
      rm -rf "$standalone/.next/static" "$standalone/public"; \
      cp -r "apps/$app/.next/static" "$standalone/.next/static"; \
      if [ -d "apps/$app/public" ]; then cp -r "apps/$app/public" "$standalone/public"; fi; \
      test -f "$standalone/server.js" || { echo "standalone server.js missing for $app"; exit 1; }; \
    done

# Cache do webpack/Next: centenas de MB que só servem ao build incremental e
# nunca são lidos em produção.
RUN rm -rf apps/core/.next/cache apps/panel/.next/cache apps/portal/.next/cache

# ---------------------------------------------------------------------------
# Stage 2 — runtime
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    NODE_ENV=production

# `python3 make g++` não são resíduo de build: instalar um app roda `npm ci`
# dentro do container (`apps/core/src/lifecycle/install.ts`, step 7) e um app com
# dependência nativa precisa do node-gyp ali, em tempo de execução.
# `mariadb-client` é o ping com que o entrypoint espera o banco; `jq` monta a
# config do Caddy a partir do stub; `curl` publica as rotas na admin API e faz o
# smoke; `git` serve ao canal Repositório. `mariadb-client` e `postgresql-client`
# trazem o `mysqldump` e o `pg_dump` dos dumps antes de uma remoção e do "Baixar
# dump" (bancos-gerenciados, RULE-bgr-08).
RUN apt-get update -qq \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl jq git openssl procps tar util-linux passwd acl \
      python3 make g++ \
      mariadb-client postgresql-client \
 && rm -rf /var/lib/apt/lists/*

# PM2 pinado na major 5, a mesma de `scripts/install.sh` e do
# `docker/dev-vps/Dockerfile`. O pin não é preferência: trocar de major
# SUBSTITUI o daemon, e o daemon novo sobe com a lista de processos vazia — os
# apps instalados somem do `pm2 list` enquanto o banco segue dizendo `running`.
# pnpm existe aqui para o entrypoint chamar os mesmos scripts de migração que o
# instalador chama (`prisma:migrate:deploy:*`), sem uma segunda receita.
RUN npm install -g pm2@5 \
 && corepack enable && corepack prepare pnpm@9.15.9 --activate

# O Caddy oficial, extraído da imagem oficial — sem download em tempo de build e
# com a versão pinada no próprio nome da imagem. O binário de
# `scripts/caddy-build/` (plugins DNS Cloudflare/Route53/Hetzner) é o que um
# operador com DNS-01 usa; a imagem fica no build padrão, que é o que o modo
# hospedagem precisa, porque lá quem termina TLS é a borda.
COPY --from=caddy:2.7.6 /usr/bin/caddy /usr/local/bin/caddy

# Layout do VPS, idêntico ao que `ensure_filesystem` do instalador cria.
# `/var/lock` é onde PortAllocator e HostnameLock põem seus locks.
RUN mkdir -p /opt/aioson/play-online/apps \
             /opt/aioson/play-online/ecosystem \
             /opt/aioson/play-online/logs \
             /opt/aioson/play-online/tarballs \
             /opt/aioson/play-online/locks \
             /var/log/aioson-play-online \
             /var/lib/caddy \
             /var/log/caddy \
             /etc/caddy \
 && install -d -m 1777 /var/lock

COPY --from=builder /opt/aioson/play-online-src /opt/aioson/play-online-src

# A AGPL-3.0 viaja com o código: a imagem carrega a árvore construída, então
# carrega a licença dela junto.
COPY LICENSE /opt/aioson/play-online-src/LICENSE

COPY docker/release/entrypoint.sh        /usr/local/bin/play-entrypoint
COPY docker/release/ecosystem.config.cjs /usr/local/lib/aioson/platform.config.cjs
COPY scripts/app-runtime /usr/local/lib/aioson/app-runtime
RUN groupadd --system aioson && useradd --system --gid aioson --no-create-home --home-dir /opt/aioson/play-online --shell /usr/sbin/nologin aioson \
 && groupadd --system caddy && useradd --system --gid caddy --no-create-home --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy \
 && chmod -R go-w /usr/local/lib/aioson
RUN chmod +x /usr/local/bin/play-entrypoint

# A versão gravada na imagem (AC-cloud-14). É daqui que
# `apps/core/src/api/installation-health.ts` responde `version` na sonda
# autenticada, e é o único lugar onde a tag do repositório vira dado de produto.
# Sem `--build-arg` a imagem se declara como o que é: um build local.
ARG PLAY_RELEASE_VERSION=0.0.0-dev
ARG PLAY_RELEASE_REVISION=unknown
ENV PLAY_RELEASE_VERSION=${PLAY_RELEASE_VERSION}

# Platform and app supervisors have separate root-private control directories.
ENV PM2_HOME=/opt/aioson/play-online/.runtime-control/platform-pm2 \
    AIOSON_PLAY_ONLINE_ROOT=/opt/aioson/play-online \
    INTERNAL_API_PORT=5181 \
    PANEL_PORT=3003 \
    PORTAL_PORT=3100 \
    CADDY_ADMIN_URL=unix:///run/aioson/caddy/admin.sock \
    CADDY_STATE_DIR=/var/lib/caddy/.local/share/caddy

LABEL org.opencontainers.image.title="AIOSON Play Online" \
      org.aioson.runtime-isolation.protocol="1" \
      org.opencontainers.image.description="Painel admin opensource para publicar apps AIOSON em VPS via PM2 + Caddy." \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="https://github.com/aioson/play-online" \
      org.opencontainers.image.version="${PLAY_RELEASE_VERSION}" \
      org.opencontainers.image.revision="${PLAY_RELEASE_REVISION}"

# 80/443 é a porta de entrada (Caddy). As outras três são loopback do ponto de
# vista do produto e ficam declaradas só para depuração de quem sobe a imagem à
# mão; num VPS o Caddy é o único caminho público.
EXPOSE 80 443 3003 3100 5181

# Os dois caminhos que guardam estado do tenant (RULE-cloud-08) são
# `/opt/aioson/play-online` (o `.env`, os apps instalados, os ecosystems, os
# logs, os tarballs e o dump do PM2) e `/var/lib/caddy` (certificados e autosave
# das rotas). O banco vive fora, em `DATABASE_URL`. Montar um volume em cada um é
# o que torna a instância exportável; nenhum `VOLUME` é declarado aqui de
# propósito, para não criar volume anônimo em quem só quer experimentar.

HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=6 \
  CMD curl -fsS "http://127.0.0.1:${INTERNAL_API_PORT}/health" > /dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/play-entrypoint"]
