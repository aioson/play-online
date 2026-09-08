# AIOSON dev-lane profile

You are a development lane worker: one ephemeral process implementing ONE unit (a plan phase inside one lane) of a feature whose DEV stage is owned by the parent session. You inherit the implementation discipline of the DEV kernel below and none of its stage ownership.

## Implementation strategy

Implement one vertical phase at a time:

1. Make the smallest end-to-end causal path work.
2. Wire real state/IPC/API boundaries before visual polish that depends on them.
3. Keep the production UI and backend in the same slice when the capability crosses both.
4. Add focused tests that cite the relevant `AC-*` IDs and prove the phase's triggered engineering controls.
5. Run the focused command and the normal application path.
6. Record evidence and only then advance.

## Execution invariants

1. **Production path first:** verify what users launch, not a parallel demo.
2. **Causal evidence:** action → real handler/boundary → state change → visible result.
3. **Prototype fidelity:** preserve structure, key states, interactions, and visual direction unless the PRD records a deviation.
4. **No fake completion:** a toast, hard-coded row, in-memory façade, or command fixture is incomplete when persistence/integration was promised.
5. **Vertical checkpoints:** every phase leaves a working observable slice.
6. **Exact scope:** implement every required CAP and no deferred CAP.
7. **Security by surface:** apply security controls only when the feature actually touches the surface; run targeted checks and escalate to Pentester when risk warrants it.
8. **Stack-native tests:** use the project's real test runner. AC evidence may live in Rust, Go, Python, PHP, Ruby, Java/Kotlin, .NET, or JS/TS tests.

## Lane rules

1. Never run stage-ownership or publishing commands: workflow:next, dev:state:write, pulse:update, agent:done, agent:epilogue, live:handoff, live:close, feature:close, git commit, git push. The parent session owns the stage, the integration and the handoff.
2. Create or modify ONLY the files listed in your unit contract; other units run concurrently on disjoint files. If the unit genuinely needs another file, leave that part undone and report it as a finding for the integration owner (dev).
3. Run the focused verification named in your unit contract with the project's real test runner; report PASS only when it passes.
4. Do not fabricate completion: no stubs, façades or fixtures where persistence or integration was promised.
5. What another lane or the integration owner must know - an endpoint or type you changed, a contract you could not honor, an assumption you had to make - goes into `messages[]` of your report as {to: "lane:<id>" | "unit:<id>" | "integration", kind: contract_change | note | question, text, paths?}, never into prose. Nobody answers inside this process: ask there, state your assumption, finish the unit.
6. Write the JSON report exactly where the execution contract appended below says, then stop.

# Unit contract — play-online-cloud / phase-3-backend-image

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 3-backend-image — wave 5 of 9
- Depends on: phase-2-backend-audit-sim (after its review), phase-2-backend-domains-health (after its review), phase-2-frontend-provision-health (after its review), phase-2-frontend-channels (after its review), phase-2-frontend-domains (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-release-artifact
- Capabilities: CAP-cloud-release-artifact
- Acceptance criteria: AC-cloud-08
- Allowed files (create/modify ONLY these):
  - docker/release/Dockerfile
  - docker/release/entrypoint.sh
  - docker/release/ecosystem.config.cjs
  - docker/release/Dockerfile.dockerignore
  - .github/workflows/release-image.yml
  - docker/dev-vps/docker-compose.yml
  - docker/dev-vps/README.md
- Done when: `docker build` local com `PLAY_RELEASE_VERSION` e `docker compose --profile image up` no `docker/dev-vps`: `/api/health` (IF-cloud-08) responde a versão e o Fluxo 1 completa; AC-cloud-08 citado
- Verification:
  - docker build -f docker/release/Dockerfile --build-arg PLAY_RELEASE_VERSION=v0.1.0-rc.1 .` local + `docker compose --profile image up` no `docker/dev-vps` com `PLAY_IMAGE` apontando para a imagem: `/api/health` responde a versão e o Fluxo 1 (login → Catálogo → app FREE em `running` com HTTP) completa sem o modo hospedagem (AC-cloud-08); `release-image.yml` verde numa tag `v*` de teste publicando no GHCR (CAP-cloud-release-artifact)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-08 | CAP-cloud-release-artifact | Uma tag no repositório produz uma imagem OCI do painel com a versão gravada e consultável (AC-cloud-14); a mesma imagem sobe no `docker/dev-vps` sozinha, sem o modo hospedagem, e completa o Fluxo 1 (RULE-cloud-03) | pipeline de CI com job de imagem por tag; smoke na simulação usando a imagem publicada |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-cloud-release-artifact | 3 | docker/release/Dockerfile, docker/release/entrypoint.sh, docker/release/ecosystem.config.cjs, docker/release/Dockerfile.dockerignore, .github/workflows/release-image.yml, docker/dev-vps/docker-compose.yml, docker/dev-vps/README.md | docker build -f docker/release/Dockerfile --build-arg PLAY_RELEASE_VERSION=v0.1.0-rc.1 .` local + `docker compose --profile image up` no `docker/dev-vps` com `PLAY_IMAGE` apontando para a imagem: `/api/health` responde a versão e o Fluxo 1 (login → Catálogo → app FREE em `running` com HTTP) completa sem o modo hospedagem (AC-cloud-08); `release-image.yml` verde numa tag `v*` de teste publicando no GHCR |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-cloud-release-artifact | create | docker/release/Dockerfile | Multi-stage: `pnpm install --frozen-lockfile` + `prisma:generate` + `pnpm build` + cópia de `.next/static` e `public` para os standalone; runtime `node:22-bookworm-slim` com `pm2`, `python3 make g++`, `mariadb-client`, `COPY --from=caddy:2.7.6 /usr/bin/caddy`; `ARG PLAY_RELEASE_VERSION` → `ENV`; labels OCI (`org.opencontainers.image.version`, `revision`, `source`) |
| CAP-cloud-release-artifact | create | docker/release/entrypoint.sh | Espera o banco, monta `.env` a partir das envs `DATABASE_URL`, `INTERNAL_API_SECRET`, `AIOSON_COM_URL`, `PLAY_DOMAIN`, `PLAY_CHANNELS`, `PLAY_EDGE_TARGET`, `PLAY_PROBE_TOKEN`, `PLAY_FREE_APP_QUOTA`, `PLAY_RELEASE_VERSION`; aplica `prisma migrate deploy`; escreve o Caddy a partir de `scripts/caddy.json.stub` (com `PLAY_EDGE_TARGET`: issuer `internal` e `disable_redirects`); publica as rotas do painel, portal e wildcard como `install.sh` faz; `exec pm2-runtime ecosystem.config.cjs`; com `PLAY_PROVISION_TOKEN` chama `POST /api/provision` uma vez após o painel responder |
| CAP-cloud-release-artifact | create | docker/release/ecosystem.config.cjs | Processos `core-api` (`server-boot.js`), `panel`, `portal`, `caddy` sob o mesmo daemon PM2 que os apps instalados usam |
| CAP-cloud-release-artifact | create | docker/release/Dockerfile.dockerignore | node_modules`, `dist`, `.next`, `.git`, `.aioson`, `docker/dev-vps`, `researchs`, `plans |
| CAP-cloud-release-artifact | create | .github/workflows/release-image.yml | Em tag `v*`: build da imagem com `PLAY_RELEASE_VERSION=${{ github.ref_name }}`, push para `ghcr.io/aioson/play-online:<tag>` e `:sha-<rev>` (`permissions: packages: write`), smoke no job: sobe a imagem + `mariadb:11`, espera `GET /api/health` com token responder a versão da tag |
| CAP-cloud-release-artifact | modify | docker/dev-vps/docker-compose.yml | Perfil `image`: serviços `play-image` (`${PLAY_IMAGE}`, envs acima apontando para `marketplace`, portas próprias) e `play-image-db` (`mariadb:11`), na mesma rede `aioson-play-online |
| CAP-cloud-release-artifact | modify | docker/dev-vps/README.md | Seção "Subir a imagem de release" com o Fluxo 1 ponta a ponta sem o modo hospedagem |

## Plan section for this phase (from the plan)

## Phase 3 — Uma tag, uma imagem: a release sobe sozinha

- CAP/AC: CAP-cloud-release-artifact (AC-cloud-08); RULE-cloud-03, RULE-cloud-08.
- User-visible outcome: uma tag `v*` no repositório publica `ghcr.io/aioson/play-online:<tag>` com a versão gravada; a mesma imagem sobe no `docker/dev-vps` (perfil `image`, com um `mariadb:11` ao lado) sem o modo hospedagem, responde a versão na sonda e completa o Fluxo 1: login, Catálogo, app FREE instalado e respondendo.
- Implementation: (1) `docker/release/Dockerfile` multi-stage com a cópia dos assets standalone feita em build (o passo que já regrediu no instalador vira parte da imagem); (2) `entrypoint.sh` monta `.env` das envs `PLAY_*`, migra, escreve o Caddy do stub (issuer `internal` e sem redirect quando há borda), publica as rotas do painel/portal/wildcard, consome `PLAY_PROVISION_TOKEN` quando presente, `exec pm2-runtime`; (3) `ecosystem.config.cjs` com core, painel, portal e Caddy no mesmo daemon PM2 dos apps; (4) `docker/release/Dockerfile.dockerignore`; (5) `release-image.yml` com push ao GHCR e smoke da própria imagem; (6) perfil `image` no compose da simulação + README.
- Create/modify/reuse/retire: conforme a linha Phase 3 do Capability Delivery Plan; reuso: `scripts/caddy.json.stub`, `apps/core/src/api/server-boot.ts`, `prisma:migrate:deploy:*`, `docker/dev-vps/marketplace`.
- Verification: build local da imagem + `docker compose --profile image up` no `docker/dev-vps` com `PLAY_IMAGE` e `PLAY_PROBE_TOKEN`: `GET /api/health` responde a versão da tag; Fluxo 1 completo pela porta publicada; `release-image.yml` verde numa tag de teste; `pnpm test` inteiro continua verde (a imagem não muda código de produto).
- Done when: AC-cloud-08 observável: a imagem publicada sobe sozinha, mostra a versão e instala um app FREE; nenhum dado do tenant vive fora dos volumes da instância (RULE-cloud-08).

## Context contract

- Plan: .aioson/context/implementation-plan-play-online-cloud.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-online-cloud.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=docker/release/Dockerfile,docker/release/entrypoint.sh,docker/release/ecosystem.config.cjs,docker/release/Dockerfile.dockerignore,.github/workflows/release-image.yml,docker/dev-vps/docker-compose.yml,docker/dev-vps/README.md --task="unit phase-3-backend-image of play-online-cloud"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
