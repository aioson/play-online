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

# Lane contract — play-online-cloud / backend

- Write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**
- Units in wave order (10); units of other lanes run concurrently on disjoint files:
  - phase-1-backend-pricing: phase 1-backend-pricing, wave 1 — apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0020_app_catalog_pricing/migration.sql, apps/core/prisma/migrations-mysql/0020_app_catalog_pricing/migration.sql, apps/core/prisma/migrations-postgresql/0020_app_catalog_pricing/migration.sql, apps/core/src/lifecycle/install.ts, apps/core/tests/lifecycle/install.test.ts
  - phase-1-backend-download: phase 1-backend-download, wave 2 — apps/core/src/install-wizard/marketplace-client.ts, apps/core/tests/install-wizard/marketplace-client.test.ts, apps/core/src/install-wizard/install-runner.ts, apps/core/tests/install-wizard/install-runner.test.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/api/routers/apps.ts, apps/core/tests/api/apps-update-entitlement.test.ts, docker/dev-vps/marketplace/server.mjs (depends on phase-1-backend-pricing after its implementation)
  - phase-2-backend-audit-sim: phase 2-backend-audit-sim, wave 3 — apps/core/src/audit/types.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0021_provisioning_audit/migration.sql, apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql, apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql, docker/dev-vps/marketplace/server.mjs, docker/dev-vps/provision.sh, scripts/install.sh (depends on phase-1-backend-pricing after its review, phase-1-frontend-catalog after its review, phase-1-backend-download after its review, phase-1-frontend-entitlement after its review)
  - phase-2-backend-domains-health: phase 2-backend-domains-health, wave 3 — apps/core/src/install-wizard/dns-probe.ts, apps/core/tests/install-wizard/dns-probe.test.ts, apps/core/src/install-wizard/index.ts, apps/core/src/api/routers/domains.ts, apps/core/tests/api/domains-onboarding.test.ts, apps/core/src/api/installation-health.ts, apps/core/src/api/routers/installations.ts, apps/core/tests/api/installation-health.test.ts (depends on phase-1-backend-pricing after its review, phase-1-frontend-catalog after its review, phase-1-backend-download after its review, phase-1-frontend-entitlement after its review)
  - phase-3-backend-image: phase 3-backend-image, wave 5 — docker/release/Dockerfile, docker/release/entrypoint.sh, docker/release/ecosystem.config.cjs, docker/release/Dockerfile.dockerignore, .github/workflows/release-image.yml, docker/dev-vps/docker-compose.yml, docker/dev-vps/README.md (depends on phase-2-backend-audit-sim after its review, phase-2-backend-domains-health after its review, phase-2-frontend-provision-health after its review, phase-2-frontend-channels after its review, phase-2-frontend-domains after its review)
  - phase-4-backend-hosting-core: phase 4-backend-hosting-core, wave 6 — apps/hosting/package.json, apps/hosting/tsconfig.json, apps/hosting/vitest.config.ts, apps/hosting/prisma/schema.prisma, apps/hosting/prisma/migrations/0001_tenant_directory/migration.sql, apps/hosting/src/config.ts, apps/hosting/tests/config.test.ts, apps/hosting/src/tenant-directory.ts, apps/core/src/index.ts (depends on phase-3-backend-image after its review)
  - phase-4-backend-hosting-provisioner: phase 4-backend-hosting-provisioner, wave 7 — apps/hosting/src/aioson-com-client.ts, apps/hosting/src/provisioner.ts, apps/hosting/src/edge/routes.ts, apps/hosting/src/edge/pages.ts, apps/hosting/src/reconciler.ts, apps/hosting/tests/provisioner.test.ts, apps/hosting/tests/edge-routes.test.ts, apps/hosting/tests/reconciler.test.ts (depends on phase-4-backend-hosting-core after its implementation)
  - phase-4-backend-hosting-api: phase 4-backend-hosting-api, wave 8 — apps/hosting/src/api/server.ts, apps/hosting/src/api/server-boot.ts, apps/hosting/tests/api-server.test.ts, docker/hosting/docker-compose.yml, docker/hosting/edge.json, docker/hosting/.env.example, docker/hosting/README.md (depends on phase-4-backend-hosting-provisioner after its implementation)
  - phase-4-backend-hosting-cli: phase 4-backend-hosting-cli, wave 8 — apps/hosting/src/cli/index.ts, apps/hosting/src/cli/base.ts, apps/hosting/src/cli/commands/tenant-create.ts, apps/hosting/src/cli/commands/tenant-suspend.ts, apps/hosting/src/cli/commands/tenant-resume.ts, apps/hosting/src/cli/commands/tenant-remove.ts, apps/hosting/src/cli/commands/tenant-list.ts, apps/hosting/src/cli/commands/reconcile.ts (depends on phase-4-backend-hosting-provisioner after its implementation)
  - phase-5-backend-integration: phase 5-backend-integration, wave 9 — .aioson/plans/play-online-cloud/harness-contract.json, .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json, .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json (depends on phase-4-backend-hosting-core after its review, phase-4-frontend-quota after its review, phase-4-backend-hosting-provisioner after its review, phase-4-backend-hosting-api after its review, phase-4-backend-hosting-cli after its review)

# Unit contract — play-online-cloud / phase-1-backend-pricing

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 1-backend-pricing — wave 1 of 9
- Scope: CAP-cloud-catalog-free-account
- Capabilities: CAP-cloud-catalog-free-account
- Acceptance criteria: AC-cloud-04
- Allowed files (create/modify ONLY these):
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0020_app_catalog_pricing/migration.sql
  - apps/core/prisma/migrations-mysql/0020_app_catalog_pricing/migration.sql
  - apps/core/prisma/migrations-postgresql/0020_app_catalog_pricing/migration.sql
  - apps/core/src/lifecycle/install.ts
  - apps/core/tests/lifecycle/install.test.ts
- Done when: `pnpm --filter @aioson-play-online/core prisma:migrate:dev` aplica `0020` e `pnpm --filter @aioson-play-online/core test` verde com `catalogPricing` opcional coberto
- Verification:
  - pnpm --filter @aioson-play-online/panel test` (catalog-states citando AC-cloud-04) + `pnpm --filter @aioson-play-online/core prisma:migrate:dev` (0020) + `pnpm --filter @aioson-play-online/core test` + smoke no painel real com conta gratuita: lista completa FREE/PAID, FREE instala até `running`, PAID sem assinatura mostra "Assine para instalar" (CAP-cloud-catalog-free-account)

# Unit contract — play-online-cloud / phase-1-backend-download

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 1-backend-download — wave 2 of 9
- Depends on: phase-1-backend-pricing (after its implementation) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-entitlement-download, CAP-cloud-catalog-free-account, CAP-cloud-app-subscription
- Capabilities: CAP-cloud-entitlement-download, CAP-cloud-catalog-free-account, CAP-cloud-app-subscription
- Acceptance criteria: AC-cloud-01, AC-cloud-03, AC-cloud-02, AC-cloud-04
- Allowed files (create/modify ONLY these):
  - apps/core/src/install-wizard/marketplace-client.ts
  - apps/core/tests/install-wizard/marketplace-client.test.ts
  - apps/core/src/install-wizard/install-runner.ts
  - apps/core/tests/install-wizard/install-runner.test.ts
  - apps/core/src/install-wizard/wizard-router.ts
  - apps/core/src/api/routers/apps.ts
  - apps/core/tests/api/apps-update-entitlement.test.ts
  - docker/dev-vps/marketplace/server.mjs
- Done when: `pnpm --filter @aioson-play-online/core test` verde servindo IF-cloud-01 e IF-cloud-02; o marketplace simulado serve IF-cloud-03 e IF-cloud-06 com os modos de falha; AC-cloud-01 e AC-cloud-03 citados
- Verification:
  - pnpm --filter @aioson-play-online/core test` (marketplace-client, install-runner e apps-update-entitlement citando AC-cloud-01) + `pnpm --filter @aioson-play-online/panel test` (entitlement-states citando AC-cloud-02) + smoke no `docker/dev-vps` com o marketplace simulado em `paid_missing`, `identity_rejected`, `dead` e `paid_expired`: instalação e atualização mostram os quatro estados e nada é baixado (CAP-cloud-entitlement-download)
  - pnpm --filter @aioson-play-online/panel test` (catalog-states citando AC-cloud-04) + `pnpm --filter @aioson-play-online/core prisma:migrate:dev` (0020) + `pnpm --filter @aioson-play-online/core test` + smoke no painel real com conta gratuita: lista completa FREE/PAID, FREE instala até `running`, PAID sem assinatura mostra "Assine para instalar" (CAP-cloud-catalog-free-account)
  - npm test` no `aioson-com` (app-entitlements e app-subscription-route citando AC-cloud-03) + smoke local: assinar e cancelar no marketplace simulado muda o estado por linha do Catálogo no painel real na consulta seguinte (CAP-cloud-app-subscription)

# Unit contract — play-online-cloud / phase-2-backend-audit-sim

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 2-backend-audit-sim — wave 3 of 9
- Depends on: phase-1-backend-pricing (after its review), phase-1-frontend-catalog (after its review), phase-1-backend-download (after its review), phase-1-frontend-entitlement (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-headless-first-run, CAP-cloud-channel-config, CAP-cloud-managed-hint, CAP-cloud-health-version
- Capabilities: CAP-cloud-headless-first-run, CAP-cloud-channel-config, CAP-cloud-managed-hint, CAP-cloud-health-version
- Acceptance criteria: AC-cloud-05, AC-cloud-06, AC-cloud-07, AC-cloud-14
- Allowed files (create/modify ONLY these):
  - apps/core/src/audit/types.ts
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0021_provisioning_audit/migration.sql
  - apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql
  - apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql
  - docker/dev-vps/marketplace/server.mjs
  - docker/dev-vps/provision.sh
  - scripts/install.sh
- Done when: `prisma:migrate:dev` aplica `0021`; `install.sh` aceita `--provision-token`, `--channels`, `--edge-target`, `--probe-token` e grava IF-cloud-07; `bash -n` e `shellcheck` verdes; o simulado serve IF-cloud-06
- Verification:
  - pnpm --filter @aioson-play-online/panel test` (provisioning citando AC-cloud-05) + `prisma:migrate:dev` (0021) + smoke no `docker/dev-vps`: `vps-provision` com `PLAY_PROVISION_TOKEN` cria a instalação sem abrir navegador, o cliente entra pelo `/login` direto em `/apps`; token repetido é recusado com auditoria (CAP-cloud-headless-first-run)
  - pnpm --filter @aioson-play-online/panel test` (channel-config e two-channel-curation citando AC-cloud-06) + smoke visual no painel real com `PLAY_CHANNELS=catalog`: nav e estado vazio só com Catálogo, `/repository` indisponível, callback 404; com default, AC-refound-01 intacto (CAP-cloud-channel-config)
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (dns-probe, domains-onboarding, domain-actions citando AC-cloud-07) + smoke manual com domínio real e `PLAY_EDGE_TARGET` definido (guia mostra CNAME e valida) e sem (IP como hoje) (CAP-cloud-managed-hint)
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (installation-health e health-route citando AC-cloud-14) + smoke: `curl -H 'Authorization: Bearer <token>' https://play.<domínio>/api/health` devolve versão e componentes; sem token 401; `curl 127.0.0.1:5181/health` continua `{ ok:true } (CAP-cloud-health-version)

# Unit contract — play-online-cloud / phase-2-backend-domains-health

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 2-backend-domains-health — wave 3 of 9
- Depends on: phase-1-backend-pricing (after its review), phase-1-frontend-catalog (after its review), phase-1-backend-download (after its review), phase-1-frontend-entitlement (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-managed-hint, CAP-cloud-health-version
- Capabilities: CAP-cloud-managed-hint, CAP-cloud-health-version
- Acceptance criteria: AC-cloud-07, AC-cloud-14
- Allowed files (create/modify ONLY these):
  - apps/core/src/install-wizard/dns-probe.ts
  - apps/core/tests/install-wizard/dns-probe.test.ts
  - apps/core/src/install-wizard/index.ts
  - apps/core/src/api/routers/domains.ts
  - apps/core/tests/api/domains-onboarding.test.ts
  - apps/core/src/api/installation-health.ts
  - apps/core/src/api/routers/installations.ts
  - apps/core/tests/api/installation-health.test.ts
- Done when: `pnpm --filter @aioson-play-online/core test` verde servindo IF-cloud-04 e IF-cloud-05; AC-cloud-07 e AC-cloud-14 citados
- Verification:
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (dns-probe, domains-onboarding, domain-actions citando AC-cloud-07) + smoke manual com domínio real e `PLAY_EDGE_TARGET` definido (guia mostra CNAME e valida) e sem (IP como hoje) (CAP-cloud-managed-hint)
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (installation-health e health-route citando AC-cloud-14) + smoke: `curl -H 'Authorization: Bearer <token>' https://play.<domínio>/api/health` devolve versão e componentes; sem token 401; `curl 127.0.0.1:5181/health` continua `{ ok:true } (CAP-cloud-health-version)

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

# Unit contract — play-online-cloud / phase-4-backend-hosting-core

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 4-backend-hosting-core — wave 6 of 9
- Depends on: phase-3-backend-image (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-operator-config, CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-operator-config, CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-12, AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15
- Allowed files (create/modify ONLY these):
  - apps/hosting/package.json
  - apps/hosting/tsconfig.json
  - apps/hosting/vitest.config.ts
  - apps/hosting/prisma/schema.prisma
  - apps/hosting/prisma/migrations/0001_tenant_directory/migration.sql
  - apps/hosting/src/config.ts
  - apps/hosting/tests/config.test.ts
  - apps/hosting/src/tenant-directory.ts
  - apps/core/src/index.ts
- Done when: `pnpm install` reconhece o workspace; `pnpm --filter @aioson-play-online/hosting test` verde (config com dois operadores, AC-cloud-12 citado); `pnpm typecheck` verde com `caddy` exportado do core
- Verification:
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)
  - pnpm --filter @aioson-play-online/hosting test` (config citando AC-cloud-12) + smoke: segundo `.env` com outro domínio base e outro Bearer sobe uma segunda borda na simulação e provisiona um tenant no próprio domínio (CAP-cloud-operator-config)

# Unit contract — play-online-cloud / phase-4-backend-hosting-provisioner

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 4-backend-hosting-provisioner — wave 7 of 9
- Depends on: phase-4-backend-hosting-core (after its implementation) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-09, AC-cloud-11, AC-cloud-15, AC-cloud-10
- Allowed files (create/modify ONLY these):
  - apps/hosting/src/aioson-com-client.ts
  - apps/hosting/src/provisioner.ts
  - apps/hosting/src/edge/routes.ts
  - apps/hosting/src/edge/pages.ts
  - apps/hosting/src/reconciler.ts
  - apps/hosting/tests/provisioner.test.ts
  - apps/hosting/tests/edge-routes.test.ts
  - apps/hosting/tests/reconciler.test.ts
- Done when: `pnpm --filter @aioson-play-online/hosting test` verde: rollback por passo, idempotência por conta, suspend aguardando `busy` (IF-cloud-05 via IF-cloud-08), `ask` só para hosts registrados, páginas nos dois temas; AC-cloud-09, AC-cloud-11 e AC-cloud-15 citados
- Verification:
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)

# Unit contract — play-online-cloud / phase-4-backend-hosting-api

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 4-backend-hosting-api — wave 8 of 9
- Depends on: phase-4-backend-hosting-provisioner (after its implementation) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15
- Allowed files (create/modify ONLY these):
  - apps/hosting/src/api/server.ts
  - apps/hosting/src/api/server-boot.ts
  - apps/hosting/tests/api-server.test.ts
  - docker/hosting/docker-compose.yml
  - docker/hosting/edge.json
  - docker/hosting/.env.example
  - docker/hosting/README.md
- Done when: `pnpm --filter @aioson-play-online/hosting test` verde servindo IF-cloud-09; `docker compose config` válido em `docker/hosting`
- Verification:
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)

# Unit contract — play-online-cloud / phase-4-backend-hosting-cli

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 4-backend-hosting-cli — wave 8 of 9
- Depends on: phase-4-backend-hosting-provisioner (after its implementation) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15
- Allowed files (create/modify ONLY these):
  - apps/hosting/src/cli/index.ts
  - apps/hosting/src/cli/base.ts
  - apps/hosting/src/cli/commands/tenant-create.ts
  - apps/hosting/src/cli/commands/tenant-suspend.ts
  - apps/hosting/src/cli/commands/tenant-resume.ts
  - apps/hosting/src/cli/commands/tenant-remove.ts
  - apps/hosting/src/cli/commands/tenant-list.ts
  - apps/hosting/src/cli/commands/reconcile.ts
- Done when: `pnpm --filter @aioson-play-online/hosting build` e `play-hosting --help` listam os seis comandos; `tenant-remove` sem `--confirm` não age
- Verification:
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)

# Unit contract — play-online-cloud / phase-5-backend-integration

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 5-backend-integration — wave 9 of 9
- Depends on: phase-4-backend-hosting-core (after its review), phase-4-frontend-quota (after its review), phase-4-backend-hosting-provisioner (after its review), phase-4-backend-hosting-api (after its review), phase-4-backend-hosting-cli (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-entitlement-download, CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-entitlement-download, CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-01, AC-cloud-02, AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15
- Allowed files (create/modify ONLY these):
  - .aioson/plans/play-online-cloud/harness-contract.json
  - .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json
  - .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json
- Done when: `aioson harness:check . --slug=play-online-cloud` válido; os dois roteiros verdes via `aioson browser:run` na simulação; `pnpm typecheck && pnpm build && pnpm test` e `npm test` no `aioson-com` verdes
- Verification:
  - pnpm --filter @aioson-play-online/core test` (marketplace-client, install-runner e apps-update-entitlement citando AC-cloud-01) + `pnpm --filter @aioson-play-online/panel test` (entitlement-states citando AC-cloud-02) + smoke no `docker/dev-vps` com o marketplace simulado em `paid_missing`, `identity_rejected`, `dead` e `paid_expired`: instalação e atualização mostram os quatro estados e nada é baixado (CAP-cloud-entitlement-download)
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)
