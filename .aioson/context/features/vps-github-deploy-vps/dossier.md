---
feature_slug: vps-github-deploy-vps
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-12-03T00:33:50.566Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-12-03T00:33:50.566Z
bootstrap_hash: e7965ed920be
---
## Why

O Play desktop já sabe configurar uma publicação do GitHub, escolher um commit, voltar uma versão,
mandar a cópia deste computador para um app de teste e mostrar a saúde da VPS. Falta o outro lado: o
Play Online da VPS ainda não tem essas rotas no túnel. Esta feature entrega esse lado, na forma exata
do §9 de `.aioson/docs/integrations/play-online-vps-contract.md`.

A VPS lê o repositório com uma chave de leitura própria, gerada nela, uma por repositório. Ela guarda
a configuração da publicação e publica só o commit que alguém mandou publicar, com um clique no Play
ou no painel. Se a versão nova falhar, a anterior continua no ar. A VPS também mede processador,
memória, disco e tráfego por dia, e o Play mostra essas medidas.

## What

_(não encontrado — preencher manualmente)_

## Code Map

```yaml
files: []
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(populado via dossier:link-rule)_

## Agent Trail

- **2026-12-03T00:33:50.566Z** | @product | _prd_

<!-- sha256:49b27a72c9891b495df3889dd21491c35799e2b38ccd18487b77c1da29de913a -->
**2026-12-03T00:33:50.580Z** | @product | _Agent Trail_

PRD: .aioson/context/prd-vps-github-deploy-vps.md; outcome: VPS side of contract §9 (capabilities, GET /apps fields, per-repo read key, publications, chosen-commit deploy with steps and deploy lock, history/rollback incl. panel deploys, test app, play->github, health block, 7 codes, redaction); cut: auto-deploy, key rotation, .env encryption, commit picker in panel, seed on GitHub first deploy; required CAPs: 11; open contract questions: actor name for Play deploys, env_hidden on PATCH, error code for 400; implementation waits for vps-app-databases to close

<!-- sha256:1d0e88a400b2e100f806c3efecc13ac7ff11438fa10a8a5c24cc7ea353865975 -->
**2026-12-03T00:39:17.309Z** | @sheldon | _Agent Trail_

PRD enriched in place (44 AC, 21 BR); value delta: test-app row shape the Play filters on (origin play + test_of + shared project_key), name/host refusals on publication and test app, interrupted deploy recovery, app_not_found for non-github ids, panel Deploy reads with the repo key (no token); opportunity disposition: none beats the contract baseline; GitHub host-key pinning deferred to @planner; prototype deviations: none (prototype none); remaining risks: contract Qs 1-3 to settle in both repos, traffic measurement from inside the container, build on 1 GB VPS

<!-- sha256:db1a29d75899baa5b31ed0400ce8efaa9d992dd200a30ec71828028e1e58a959 -->
**2026-12-03T04:23:46.218Z** | @planner | _Code Map_

Plan: .aioson/context/implementation-plan-vps-github-deploy-vps.md; production entry: tunnel API apps/core/src/play-api/server.ts -> tRPC playDesktop.* (apps/core/src/api/routers/play-desktop.ts + new play-github.ts); new domain under apps/core/src/github/; migration 0038; openssh-client in docker/release/Dockerfile; pinned GitHub host keys; test app via apps.test_of; traffic via /proc/net/dev (core uses --network host); vertical phases: 1 setup+first deploy, 2 chosen-commit deploy/history/panel, 3 manage/env, 4 test app + play->github, 5 health, 6 capabilities on + Play walkthroughs; execution single, one delivery (owner choice 2026-12-03); starts only after vps-app-databases closes

## Revision Requests

_(vazio)_
