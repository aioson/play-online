---
slug: simulacao-vps-flow-deck
status: done
lane: simple-plan
owner: dev
created: 2026-09-02
completed: 2026-09-02
---

# Simulação local: instalar o Flow Deck pelo painel, num VPS de mentira

## Objetivo

Fechar a última peça que falta para exercitar o caminho de produção inteiro em
Docker — do Catálogo ao subdomínio servindo o app — usando o `flow-deck` como
sujeito, e publicar o tutorial em `tutorials/`.

## Por que existe trabalho a fazer

O `docker/dev-vps` já sobe um Ubuntu com systemd, roda o `scripts/install.sh`
de produção e deixa API + painel + portal + Caddy de pé. O que ele **não** tem
é o outro lado do fio: o painel busca o Catálogo em
`GET {AIOSON_COM_URL}/api/aioson-play/apps?targets=vps` e o core baixa o build
em `GET {AIOSON_COM_URL}/api/marketplace/apps/{slug}/versions/{v}/download`.
Nenhuma das duas rotas existe no `aioson.com` ainda — é o QA-FINDING-04 /
OQ-5, documentado em `.aioson/docs/integrations/play-online-vps-catalog.md`
§1 ("Falta o provedor").

Sem provedor, o Catálogo do painel só alcança o estado (e) "indisponível" e a
instalação nunca começa. O stub fecha esse buraco **localmente**, falando o
contrato já escrito, sem tocar em `apps/` nem em `packages/`.

## Context selected

`aioson context:brief . --agent=dev --mode=executing` — must_load aplicados:
`rules/source-code-language-convention.md`, `rules/disk-first-artifacts.md`,
`rules/output-brevity.md`, `context/project.context.md`, `dev-state.md`.
Referências abertas por relevância direta:

- `.aioson/docs/integrations/play-online-vps-catalog.md` — contrato do Catálogo
  (formato da linha, 401 vs 403, array puro ou `{apps}`).
- `packages/shared/src/manifest/schema-v2.ts` + `validator.ts` — o que um
  manifest precisa ter para `canInstallOnVps` liberar.
- `apps/core/src/install-wizard/marketplace-client.ts` — rota e header
  `x-checksum-sha256` do download.
- `apps/core/src/install-wizard/env-example-parser.ts` — convenção do
  `.env.example` que vira formulário no wizard.
- `apps/core/src/cli/runners/tar-extractor.ts` — layout aceito do tarball.
- `docker/dev-vps/README.md` — o ambiente que já existe.

## Padrão existente a seguir

`docker/dev-vps/` inteiro: shell POSIX com `log/warn/fail` coloridos, comentário
de cabeçalho explicando a decisão, serviços declarados no compose com defaults
sobrescrevíveis por `.env`. O stub segue o mesmo formato; nada de framework novo.

## Alavancagem antes de código custom

- Servidor do stub: `node:http` puro sobre a imagem `node:22-alpine` já
  disponível — **sem Dockerfile próprio e sem dependência npm**. O compose monta
  o diretório e roda `node /srv/server.mjs`.
- Empacotamento: `tar` do busybox, não uma lib.
- Sessão de dono: `/dev-login`, a rota que o repo já tem (fechada por
  `PANEL_DEV_LOGIN=1`), em vez de mexer no login real.
- Roteamento por subdomínio: `sslip.io`, como o README já faz.

## Estrutura e fronteira de dados

Tudo novo vive em `docker/dev-vps/marketplace/` e `tutorials/`. O stub é
efêmero: empacota em `/var/lib/marketplace` (volume), nunca escreve no repo.
A UI real do Flow Deck entra por bind mount somente-leitura do tree upstream
(`FLOW_DECK_SRC`), não é copiada para dentro deste repositório.

## Paths esperados

| Path | Tipo |
|---|---|
| `docker/dev-vps/marketplace/server.mjs` | behavior |
| `docker/dev-vps/marketplace/apps/flow-deck/server.mjs` | behavior |
| `docker/dev-vps/marketplace/apps/flow-deck/manifest.json` | behavior |
| `docker/dev-vps/simulate.sh` | behavior |
| `docker/dev-vps/docker-compose.yml` | behavior (aditivo) |
| `docker/dev-vps/marketplace/apps/flow-deck/package.json` | support |
| `docker/dev-vps/marketplace/apps/flow-deck/.env.example` | support |
| `docker/dev-vps/Dockerfile` | support (uma linha `COPY`) |
| `docker/dev-vps/README.md` | support |
| `tutorials/index.html` | support |

## Opções consideradas

**Incluir agora**

- Stub servindo Catálogo + download + as rotas de installation/workspace que o
  painel chama, com os cinco desfechos do AC-refound-09 controláveis por
  `MARKETPLACE_MODE` — o mesmo instrumento que o harness de QA já usa.
- Pacote VPS do Flow Deck com `manifest_schema_version: "2.0"`,
  `targets: ["desktop","vps"]` e `vps_partial: true`.

**Adiar**

- Rodar o backend Express + Prisma real do Flow Deck no VPS. Exige lockfile
  novo (a dep `@aioson/auth-sdk` aponta para caminho absoluto do Windows),
  binários nativos (`sharp`, engines do Prisma), MySQL provisionado e um
  processo único no lugar do `concurrently` do `start`. É trabalho de
  empacotamento **no repo do Flow Deck**, não deste. O que a simulação instala
  serve a UI construída de verdade e responde `/api/health`; `vps_partial:
  true` + `vps_partial_notes` é exatamente o campo do contrato para declarar
  isso, e o wizard mostra o aviso ao dono.

**Escalar**

- Fazer o login real do painel respeitar `AIOSON_COM_URL`
  (`auth-actions.ts:57` instancia `HttpAiosonComClient()` sem `baseURL`,
  enquanto o Catálogo usa `owner-bearer.ts:66`). É superfície de auth: fora do
  Simple Plan. Registrado para `@product`/`@pentester`; a simulação usa
  `/dev-login`, que não depende disso.

## Critério de pronto

1. `docker compose up -d` sobe VPS + Postgres + marketplace.
2. `vps-simulate` deixa `AIOSON_COM_URL` e `PANEL_DEV_LOGIN` no
   `/opt/aioson/play-online/.env` e reinicia API + painel.
3. O Catálogo do painel lista o Flow Deck com o aviso de `vps_partial`.
4. O wizard instala: download → checksum → extract → env → PM2 → Caddy →
   healthcheck, tudo pelo caminho de produção.
5. `http://flow-deck.127-0-0-1.sslip.io` serve a UI, e
   `/api/health` responde 200 via Caddy.
6. O app aparece em `/apps` com status `running` e o domínio ligado.
7. `tutorials/index.html` existe e descreve exatamente esses passos.

## Verificação

```bash
cd docker/dev-vps
docker compose up -d --build
docker compose exec vps vps-provision      # idempotente
docker compose exec vps vps-sync panel     # Fase 6 ainda sem commit
docker compose exec vps vps-simulate
aioson browser:run . --script=docker/dev-vps/walkthrough-flow-deck.json \
  --url=https://play.127-0-0-1.sslip.io --cdp=http://127.0.0.1:9222
```

## Resultado (2026-09-02)

`walkthrough-flow-deck.json` **PASS** três vezes: na primeira montagem, depois
de recriar o container do zero e reprovisionar, e depois das correções de
produto (agora com as duas asserções de regressão dos canais de publicação). Catálogo lista o
Flow Deck com o selo `VPS parcial` → wizard baixa e confere o checksum → o
pipeline instala → o app responde 200 em `https://flow-deck.127-0-0-1.sslip.io`,
com `pm2ProcessName: flow-deck`, porta 3300 e o valor de
`FLOW_DECK_BOARD_TITLE` digitado no wizard chegando ao processo. `Domínios`
lista o hostname vinculado ao app. `aioson-auth` responde `{"status":"ok"}` em
`https://auth.127-0-0-1.sslip.io/health`, com 18 tabelas em `aioson_auth` e
`AuthDatabaseMetadata.provider = mysql`. O app serve
`/config.json` com `{"authUrl":"https://auth.127-0-0-1.sslip.io","bindingId":"flow-deck"}`
e a interface abre na tela de login do AIOSON Auth, não mais na de configuração.
`pnpm typecheck` limpo e `pnpm test` 683 PASS (679 antes; +4 dos testes novos).

## Desvio do plano: correções de produto

Sete defeitos bloqueavam o caminho prometido e foram corrigidos fora do escopo
original do plano — os três primeiros porque sem eles a entrega é impossível e
contorná-los na camada de simulação esconderia o que a simulação existe para
revelar; os dois últimos por decisão explícita do dono nesta sessão.

- `scripts/systemd/aioson-play-online.service` — `/run/lock` em
  `ReadWritePaths`. Sem isso, `ProtectSystem=strict` deixa o diretório de locks
  somente-leitura e **toda** instalação de app morre em `allocate_port` com
  `EROFS`, em qualquer VPS.
- `scripts/install.sh` — `write_auth_env` gerava um `.env` sem `MASTER_KEY`
  (o aioson-auth aborta no boot) e sem `AUTH_DATABASE_PROVIDER` (o registry cai
  em sqlite).
- `scripts/install.sh` — o aioson-auth passa a usar o motor do VPS
  (`aioson_auth` no MariaDB/Postgres) em vez de um arquivo SQLite. O serviço já
  suportava os três providers por ADR-F-01.
- `apps/core/src/pm2-wrapper/` — `Pm2ClientLike.dump()` (`pm2 save`) e chamada
  em todo `start`/`stop`/`restart`/`remove`. Sem o dump, `pm2 resurrect` não
  tem o que replayar e um reboot derruba todos os apps em definitivo
  (AC-RC-15). 2 testes novos.
- `apps/panel` — o ponteiro `installSessionId` deixou de trancar os canais de
  publicação: desvio condicional ao estado real da sessão em `/install` e
  `/repository`, `releaseInstallSession()` ao concluir no stream, e liberação
  também quando o core recusa o cancelamento por estado terminal.
- `apps/panel/app/dev-login/route.ts` — o redirect apontava para
  `http://localhost:3003/apps` fixo. Atrás do Caddy, em qualquer domínio, o
  operador era jogado numa página offline logo depois de a sessão ter sido
  criada com sucesso. Agora o `Location` é relativo: o navegador resolve contra
  a URL corrente, preservando esquema (o cookie é `Secure`) e host, sem que
  nenhum header de entrada participe da escolha do destino.
- `apps/core/src/lifecycle/install.ts` — o passo `write_env` entrega
  `VITE_AIOSON_AUTH_URL` ao app a partir de `AIOSON_AUTH_URL`, como o canal
  Repositório já fazia. Um build congelado no publish não tem outro jeito de
  descobrir o auth do VPS que o instalou. 2 testes novos.
- `scripts/install.sh` — `ALLOWED_ORIGINS` deixou de gravar
  `https://*.dominio`. O aioson-auth compara origem por igualdade exata
  (`lib/app-origin.ts`), então o curinga nunca casava: todo app instalado em
  `slug.dominio` levava `403 cors_origin_not_allowed` ao autenticar. Origem de
  app pertence ao `allowed_origins_json` do vínculo, não à config global.

Fora deste repositório, com a mesma autorização: `C:/dev/playapps/flow-deck`
passou a ler `/config.json` antes do primeiro render
(`src/features/auth/auth-config.ts`, `src/main.tsx`), com `import.meta.env`
como fallback — desktop e `vite dev` inalterados.

## Achados abertos (não corrigidos)

1. `install.sh` não copia `.next/static` e `public/` para dentro de
   `.next/standalone/` — painel e portal servem 404 em todo `/_next/static/*`.
   Contornado por `vps-simulate`.
2. Config viva do Caddy perde `listen: [":80",":443"]` após provision limpo
   (achado de QA já aberto sobre `setup_caddy_full_routing`). Contornado.
3. `createAuthBinding` (`apps/panel/lib/install-actions.ts`) chama
   `POST /api/auth/admin/bindings` sem `Authorization`, rota que exige
   `validateOwnerBearer` — o 401 é engolido por um `catch` e o binding fica
   `null` em silêncio. O mesmo passo deveria registrar a origem pública do app
   em `allowed_origins_json`. É o que falta para o login do app funcionar sem
   intervenção; `vps-seed-auth` cobre isso à mão no ambiente local. O
   resolvedor do Bearer existe desde a Fase 6 (`owner-bearer.ts`).
4. `apps.env.set` grava o `.env` e chama `pm2 restart`, mas o PM2 reusa o
   ambiente do start (montado no ecosystem da instalação): o processo segue com
   os valores antigos e a tela diz que salvou. Ou o passo reescreve o ecosystem,
   ou o contrato declara que o app precisa reler o próprio `.env` — decisão de
   produto.
5. `ensure_pm2` roda `npm install -g pm2` sem pin: VPS novo hoje recebe PM2 7.x
   com stack declarado "PM2 5+".
6. Card do Catálogo quebra "Flow Deck" em duas linhas e a linha
   `slug · versão` em três, na grade de três colunas.
