# AIOSON Play Online — VPS simulado (Ubuntu 22.04 + systemd).
#
# Reproduz o alvo de produção descrito em docs/e2e-smoke.md § C15 Option B:
# um host Linux com systemd real, para que as units de scripts/systemd/
# sejam exercitadas de verdade (enable/start/resurrect no boot) em vez de
# mockadas.
#
# Diferença deliberada em relação a um VPS real: o daemon Docker NÃO roda
# aqui dentro. O socket do host é montado (ver docker-compose.yml), então os
# containers que a camada PaaS cria (bancos gerenciados, apps genéricos)
# nascem como *irmãos* deste container, não como filhos. É o mesmo modelo que
# Dokploy e Coolify usam em produção, e evita o custo e a fragilidade de
# Docker-in-Docker.

# bancos-gerenciados (CAP-bgr-servidores): a distribuição é um build arg, para
# conferir o auxiliar de bancos onde os pacotes mudam — ubuntu:22.04 (padrão),
# ubuntu:24.04 ou debian:12. PREINSTALL_MARIADB=0 deixa o MariaDB de fora, como
# num VPS que instala com `--db postgres`.
ARG BASE_IMAGE=ubuntu:22.04
FROM ${BASE_IMAGE}

ARG PREINSTALL_MARIADB=1

ENV DEBIAN_FRONTEND=noninteractive
ENV container=docker
ENV LANG=C.UTF-8

# ---------- systemd + toolchain base ----------
# mariadb-server vem pré-instalado (PREINSTALL_MARIADB=1) para que
# `ensure_database` do install.sh seja um no-op rápido: sem isso, todo
# `docker compose up` refaz o apt. Uma transação só, de propósito: num
# segundo `apt-get` o usuário `mysql` ganha outro uid, e o volume
# `/var/lib/mysql` de uma bancada existente deixa de abrir.
RUN mariadb_server="" \
 && if [ "$PREINSTALL_MARIADB" = "1" ]; then mariadb_server="mariadb-server"; fi \
 && apt-get update -qq \
 && apt-get install -y --no-install-recommends \
      systemd systemd-sysv dbus dbus-user-session \
      ca-certificates curl gnupg git build-essential openssl \
      iproute2 rsync sudo tar xz-utils procps less nano jq \
      $mariadb_server mariadb-client postgresql-client \
 && rm -rf /var/lib/apt/lists/*

# ---------- poda de units que não fazem sentido em container ----------
# Receita padrão (jrei/systemd-ubuntu): getty, udev e initctl não têm o que
# fazer aqui e só produzem ruído/falha no journal.
RUN find /lib/systemd/system/sysinit.target.wants/ \
      ! -name 'systemd-tmpfiles-setup.service' -type l -exec rm -f {} + \
 && rm -f /lib/systemd/system/multi-user.target.wants/* \
 && rm -f /etc/systemd/system/*.wants/* \
 && rm -f /lib/systemd/system/local-fs.target.wants/* \
 && rm -f /lib/systemd/system/sockets.target.wants/*udev* \
 && rm -f /lib/systemd/system/sockets.target.wants/*initctl* \
 && rm -f /lib/systemd/system/basic.target.wants/*

# ---------- Node 22 LTS ----------
# Pinado em 22 de propósito: o host de desenvolvimento pode estar em 24, mas
# o alvo declarado em package.json engines e no CI é 22.
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/* \
 && node --version

# ---------- pnpm 9 + PM2 ----------
# PM2 pinado na mesma major que o scripts/install.sh usa. Sem o pin a imagem
# pegava a 7.x, e a troca de major substitui o daemon — que sobe com a lista de
# processos vazia. Foi assim que um app instalado sumiu do `pm2 list` aqui,
# enquanto o banco seguia dizendo `running` e o subdomínio devolvia 502.
RUN npm install -g pnpm@9 pm2@5 \
 && pnpm --version && pm2 --version

# ---------- docker CLI (cliente apenas — o daemon é o do host) ----------
# O repositório segue a distribuição da imagem (ubuntu/jammy, ubuntu/noble,
# debian/bookworm), lida do /etc/os-release.
RUN . /etc/os-release \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL "https://download.docker.com/linux/${ID}/gpg" \
      -o /etc/apt/keyrings/docker.asc \
 && chmod a+r /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update -qq \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-buildx-plugin \
 && rm -rf /var/lib/apt/lists/*

# ---------- Caddy ----------
# O install.sh baixa um build custom (plugins DNS Cloudflare/Route53/Hetzner)
# de um release do GitHub. Localmente não há DNS-01 para resolver, então o
# binário oficial basta — provision.sh o entrega via --caddy-binary.
ARG CADDY_VERSION=2.7.6
RUN curl -fsSL \
      "https://github.com/caddyserver/caddy/releases/download/v${CADDY_VERSION}/caddy_${CADDY_VERSION}_linux_amd64.tar.gz" \
      -o /tmp/caddy.tgz \
 && mkdir -p /usr/local/share/aioson \
 && tar -xzf /tmp/caddy.tgz -C /tmp caddy \
 && install -m 0755 /tmp/caddy /usr/local/share/aioson/caddy \
 && rm -f /tmp/caddy.tgz /tmp/caddy \
 && /usr/local/share/aioson/caddy version

# O repo chega por bind mount vindo do Windows; sem isto o git recusa
# operar nele ("detected dubious ownership").
RUN git config --system --add safe.directory '*'

COPY provision.sh /usr/local/bin/vps-provision
COPY sync.sh      /usr/local/bin/vps-sync
COPY simulate.sh  /usr/local/bin/vps-simulate
COPY seed-auth.sh /usr/local/bin/vps-seed-auth
COPY seed-auth-operator.mjs /usr/local/share/aioson/seed-auth-operator.mjs
RUN chmod +x /usr/local/bin/vps-provision /usr/local/bin/vps-sync \
             /usr/local/bin/vps-simulate /usr/local/bin/vps-seed-auth

EXPOSE 80 443 5181 3003 3100

STOPSIGNAL SIGRTMIN+3
CMD ["/lib/systemd/systemd"]
