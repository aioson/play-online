# VPS simulado

Sobe um Ubuntu 22.04 com systemd de verdade e roda nele o `scripts/install.sh`
de produção, sem patch. Serve para exercitar o caminho que um cliente percorre
— instalador, units systemd, Caddy, PM2, MariaDB — e para produzir as
evidências live que a camada PaaS ainda não tem (harness C2–C15).

## Pré-requisitos

- Docker Desktop com integração WSL2 ligada
- O repositório na **árvore nativa do WSL2** (`~/dev/aioson-play-online`),
  não em `/mnt/c`

O segundo ponto não é preferência. Bind mount vindo do Windows passa por
9P/virtiofs e é lento; e com `core.autocrlf=true` no Git do Windows o
`install.sh` chega com CRLF e morre no Linux com
`bad interpreter: /usr/bin/env bash^M`.

## Uso

```bash
cd ~/dev/aioson-play-online/docker/dev-vps

docker compose up -d --build          # sobe o VPS (primeira vez demora)
docker compose exec vps vps-provision # roda o install.sh dentro dele
```

Ao final:

| Superfície | Endereço |
|---|---|
| Portal (site principal) | http://127-0-0-1.sslip.io |
| Painel admin | http://play.127-0-0-1.sslip.io |
| App instalado | http://&lt;slug&gt;.127-0-0-1.sslip.io |

`sslip.io` resolve qualquer `*.127-0-0-1.sslip.io` para 127.0.0.1, então o
roteamento por subdomínio — que é o ponto do produto — funciona sem editar o
`hosts` do Windows. Offline, use `PLAY_DOMAIN=aioson.test` e adicione as
entradas manualmente.

### Domínio próprio

```bash
PLAY_DOMAIN=meudominio.test docker compose up -d
docker compose exec vps vps-provision
```

## Operação

```bash
docker compose exec vps systemctl status aioson-play-online
docker compose exec vps journalctl -u aioson-play-online -f
docker compose exec vps sudo -u aioson \
  node /opt/aioson/play-online-src/apps/core/dist/cli/index.js list

docker compose down          # para, preservando volumes
docker compose down -v       # zera tudo — o próximo provision é do zero
```

O `down -v` é o teste que importa: `install.sh` promete idempotência, e um
ciclo completo a partir do nada é a única prova disso.

## Iteração rápida

`vps-provision` instala o **HEAD commitado**, via `git clone` do repo montado
— igual a um deploy real. Para o ciclo editar→ver sem commitar:

```bash
docker compose exec vps vps-sync         # tudo
docker compose exec vps vps-sync core    # só apps/core
docker compose exec vps vps-sync panel   # só o painel
```

`vps-sync` copia a árvore de trabalho suja. É atalho de desenvolvimento: o que
ele instala pode não existir em commit nenhum. Antes de concluir qualquer
coisa sobre release, volte para `vps-provision`.

## Como está montado

```
host (Windows)
└── WSL2 · Ubuntu ················ repo em ~/dev/aioson-play-online
    └── daemon Docker (Docker Desktop)
        ├── container vps ········ Ubuntu 22.04 + systemd
        │   ├── /mnt/repo ········ o repo, somente leitura
        │   ├── /opt/aioson/play-online-src
        │   ├── /opt/aioson/play-online
        │   └── Caddy :80/:443 · PM2 · MariaDB · API :5181
        ├── container postgres ··· provider secundário
        └── containers irmãos ···· o que a camada PaaS cria
```

O daemon Docker **não** roda dentro do VPS: o socket do host é montado, e os
containers que a camada PaaS provisiona (bancos gerenciados, apps genéricos)
nascem como irmãos do VPS, não como filhos. É o modelo que Dokploy e Coolify
usam em produção e evita a fragilidade do Docker-in-Docker.

Consequência prática: esses containers ficam visíveis no `docker ps` do host,
e sobrevivem a um `docker compose down` do VPS. Limpe-os pelo painel, ou por
`docker ps --filter network=aioson-play-online`.

A rede se chama `aioson-play-online` de propósito — o nome está fixo em
`apps/core/src/database-services/provisioner.ts`, que faz
`docker run --network aioson-play-online`.

## Limitações

**Auth é stub.** O `install.sh` clona o `aioson-auth` de um repositório
separado que este ambiente não tem; sem isso o instalador abortaria inteiro
(`set -e`). O `vps-provision` semeia um stub que só responde `/health`. Ele
**não emite nem valida token nenhum** — qualquer coisa que dependa de auth de
verdade precisa do repo real.

**Sem HTTPS.** Não há ACME para `sslip.io` sem DNS-01, então tudo serve em
HTTP. Isso não é um defeito do ambiente: é exatamente o fallback HTTP-only com
retry que a decisão 5 do plano fasado especifica, e vale exercitá-lo.

**`privileged: true`.** systemd exige. Ambiente local descartável apenas —
nunca num host compartilhado.
