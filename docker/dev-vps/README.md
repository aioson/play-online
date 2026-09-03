# VPS simulado

Sobe um Ubuntu 22.04 com systemd de verdade e roda nele o `scripts/install.sh`
de produção, sem patch. Serve para exercitar o caminho que um cliente percorre
— instalador, units systemd, Caddy, PM2, MariaDB — e para produzir as
evidências live que a camada PaaS ainda não tem (harness C2–C15).

## Pré-requisitos

- Docker Desktop com integração WSL2 ligada
- O repositório na **árvore nativa do WSL2** (`~/dev/aioson-play-online`),
  não em `/mnt/c`
- Para instalar apps pelo painel: o tree do app publicado e o do `aioson-auth`
  montados (`FLOW_DECK_SRC`, `AIOSON_AUTH_SRC` — defaults em
  `docker-compose.yml` apontam para `C:/dev/playapps/flow-deck` e
  `C:/dev/services/aioson-auth`)

O segundo ponto não é preferência. Bind mount vindo do Windows passa por
9P/virtiofs e é lento; e com `core.autocrlf=true` no Git do Windows o
`install.sh` chega com CRLF e morre no Linux com
`bad interpreter: /usr/bin/env bash^M`.

## Uso

```bash
cd ~/dev/aioson-play-online/docker/dev-vps

docker compose up -d --build          # sobe o VPS (primeira vez demora)
docker compose exec vps vps-provision # roda o install.sh dentro dele
docker compose exec vps vps-simulate  # liga o marketplace + sessão de dono
```

Ao final:

| Superfície | Endereço |
|---|---|
| Portal (site principal) | https://127-0-0-1.sslip.io |
| Painel admin — **entre por aqui** | https://play.127-0-0-1.sslip.io/dev-login |
| AIOSON Auth | https://auth.127-0-0-1.sslip.io |
| App instalado | https://&lt;slug&gt;.127-0-0-1.sslip.io |
| Marketplace simulado | http://localhost:15080 |

A tela `/login` do painel é o login de verdade, que troca credenciais com o
aioson.com — inalcançável daqui, então nenhuma senha funciona nela. Quem emite
a sessão neste ambiente é `/dev-login`, sem credencial, e ela só responde com
`PANEL_DEV_LOGIN=1` no ambiente.

**Use HTTPS.** O cookie de sessão do painel é `Secure`: sobre HTTP o navegador
não o guarda e o dono não passa da tela de login. O `vps-simulate` liga o CA
interno do Caddy; o navegador avisa uma vez por host e aceitar é o esperado.

O passo a passo completo — instalar o Flow Deck pelo painel e vê-lo servindo
num subdomínio — está em [`tutorials/index.html`](../../tutorials/index.html).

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

Rode `vps-simulate` depois de qualquer sync: é ele que recopia os assets do
build standalone e reinstala os units systemd a partir da árvore nova.

## Como está montado

```
host (Windows)
└── WSL2 · Ubuntu ················ repo em ~/dev/aioson-play-online
    └── daemon Docker (Docker Desktop)
        ├── container vps ········ Ubuntu 22.04 + systemd
        │   ├── /mnt/repo ········ o repo, somente leitura
        │   ├── /upstream/aioson-auth · o serviço de auth, somente leitura
        │   ├── /opt/aioson/play-online-src
        │   ├── /opt/aioson/play-online
        │   ├── /opt/aioson/auth-service
        │   └── Caddy :80/:443 · PM2 · MariaDB · API :5181
        ├── container marketplace  o "aioson.com" de mentira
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

## Marketplace simulado

O painel busca o Catálogo em `/api/aioson-play/apps?targets=vps` e o core baixa
o build em `/api/marketplace/apps/<slug>/versions/<v>/download`, ambos sob a
identidade do dono. **Nenhuma das duas rotas existe no aioson.com ainda**
(QA-FINDING-04 / OQ-5; contrato em
`.aioson/docs/integrations/play-online-vps-catalog.md`). Sem provedor, o
Catálogo só alcança "indisponível" e nenhuma instalação começa.

O container `marketplace` fala exatamente esse contrato. Ele empacota o que
estiver em `marketplace/apps/<slug>/` e, quando há um tree montado em
`/upstream/<slug>/dist`, usa a interface construída de verdade daquele app.

```bash
curl http://localhost:15080/__mode/forbidden   # força um desfecho do Catálogo
curl http://localhost:15080/__mode/list        # volta ao normal
curl http://localhost:15080/__repack           # reempacota após editar o app
```

Modos: `list`, `empty`, `unauthenticated`, `forbidden`, `server_error`,
`invalid`, `dead` — os cinco estados que o painel distingue (AC-refound-09).

## O que o `vps-simulate` ainda faz, e o que deixou de fazer

Três defeitos que este ambiente expôs **foram para o instalador** — itens I1, I2
e I3 do plano em `.aioson/context/remediation-play-online-vps.md`:

- os assets do build standalone do Next (`build_source` copia
  `.next/static` e `public/`);
- os listeners `:80`/`:443` afirmados na config viva do Caddy;
- as rotas publicadas por `@id`, sem empilhar cópia a cada re-execução.

O `vps-simulate` **não os compensa mais em silêncio**: ele confere e avisa. Um
aviso ali, logo depois de um `vps-provision`, é regressão do instalador — não
peculiaridade do ambiente. A cópia dos assets continua acontecendo porque o
`vps-sync` rebuilda sem passar pelo instalador.

O que continua sendo só do ambiente: `AIOSON_COM_URL` apontando para o
marketplace simulado, `PANEL_DEV_LOGIN`, e o emissor interno de certificado —
ACME não valida um domínio que só resolve para 127.0.0.1.

## Limitações

**Sem certificado público.** ACME não valida um domínio que só resolve para
127.0.0.1. O `vps-simulate` troca o emissor para o CA interno do Caddy; o
navegador avisa uma vez por host. O fallback HTTP-only da decisão 5 do plano
fasado continua exercitável — basta não rodar aquele passo.

**Auth cai para stub sem o tree montado.** Com `/upstream/aioson-auth`
disponível, o `vps-provision` semeia o serviço de verdade e o `install.sh` o
liga no MariaDB. Sem ele, semeia um stub que responde `/health` e nada mais —
não emite nem valida token nenhum.

**`privileged: true`.** systemd exige. Ambiente local descartável apenas —
nunca num host compartilhado.
