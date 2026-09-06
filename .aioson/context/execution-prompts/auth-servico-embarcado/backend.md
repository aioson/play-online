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

# Lane contract — auth-servico-embarcado / backend

- Write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts
- Units in wave order (6); units of other lanes run concurrently on disjoint files:
  - phase-1-backend: phase 1-backend, wave 1 — apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh
  - phase-2-backend: phase 2-backend, wave 2 — scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json
  - phase-3-backend: phase 3-backend, wave 3 — apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts
  - phase-3-backend-sim: phase 3-backend-sim, wave 3 — docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md
  - phase-4-backend: phase 4-backend, wave 4 — docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json
  - phase-5-backend: phase 5-backend, wave 5 — .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts

# Unit contract — auth-servico-embarcado / phase-1-backend

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 1-backend — wave 1 of 6
- Scope: CAP-ase-services-surface, CAP-ase-service-restart
- Capabilities: CAP-ase-services-surface, CAP-ase-service-restart
- Acceptance criteria: AC-ase-02, AC-ase-03, AC-ase-04, AC-ase-01, AC-ase-29, AC-ase-30
- Allowed files (create/modify ONLY these):
  - apps/core/src/auth-service/monitor.ts
  - apps/core/src/api/routers/auth-service.ts
  - apps/core/src/api/routers/_root.ts
  - apps/core/src/api/services.ts
  - apps/core/src/cli/services-factory.ts
  - apps/core/tests/api/auth-service-router.test.ts
  - apps/core/tests/auth-service/monitor.test.ts
  - scripts/install.sh
- Done when: `pnpm --filter @aioson-play-online/core test` verde, IF-ase-01 e IF-ase-02 servidos, AC-ase-02, AC-ase-03 e AC-ase-04 citados; `install_auth_sudoers` no instalador
- Verification:
  - pnpm --filter @aioson-play-online/panel test` + `pnpm --filter @aioson-play-online/core test` citando AC-ase-01, AC-ase-02, AC-ase-03, AC-ase-29 + Auth `src/app.ts` com `version` em `/health` + smoke em `https://play.127-0-0-1.sslip.io/services (CAP-ase-services-surface)
  - pnpm --filter @aioson-play-online/core test` (AC-ase-04) + smoke: reiniciar pela página no `docker/dev-vps` e conferir `sudo -l` do usuário `aioson (CAP-ase-service-restart)

# Unit contract — auth-servico-embarcado / phase-2-backend

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 2-backend — wave 2 of 6
- Scope: CAP-ase-secure-bootstrap
- Capabilities: CAP-ase-secure-bootstrap
- Acceptance criteria: AC-ase-05, AC-ase-06, AC-ase-07, AC-ase-28
- Allowed files (create/modify ONLY these):
  - scripts/install.sh
  - docker/dev-vps/seed-auth.sh
  - .aioson/plans/auth-servico-embarcado/harness-contract.json
  - .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json
- Done when: Instalador imprime o token de setup uma vez e grava `AUTH_SETUP_TOKEN_HASH` e `AUTH_MANAGED_BY=play`; seed recusa sem `AIOSON_SEED_ALLOWED=1`; contrato de harness com `RG-build`, `RG-migrate`, `RG-boot`, `RG-smoke` e C1–C4 válido em `aioson harness:check`; roteiro escrito
- Verification:
  - Auth: `npm run typecheck && npm run build && npm test && npm run test:integration` (AC-ase-05, AC-ase-06, AC-ase-07, AC-ase-28) + migrations nos três providers; `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado (CAP-ase-secure-bootstrap)

# Unit contract — auth-servico-embarcado / phase-3-backend

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 3-backend — wave 3 of 6
- Scope: CAP-ase-app-binding
- Capabilities: CAP-ase-app-binding
- Acceptance criteria: AC-ase-10, AC-ase-11, AC-ase-12, AC-ase-13
- Allowed files (create/modify ONLY these):
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0019_app_auth_binding/migration.sql
  - apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql
  - apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql
  - apps/core/src/api/routers/apps.ts
- Done when: `pnpm --filter @aioson-play-online/core prisma:migrate:dev` aplica `0019` e `pnpm --filter @aioson-play-online/core test` verde com IF-ase-06 servido
- Verification:
  - pnpm --filter @aioson-play-online/core prisma:migrate:dev` + `pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (AC-ase-10, AC-ase-11, AC-ase-13) + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado` (AC-ase-12) (CAP-ase-app-binding)

# Unit contract — auth-servico-embarcado / phase-3-backend-sim

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 3-backend-sim — wave 3 of 6
- Scope: CAP-ase-app-binding
- Capabilities: CAP-ase-app-binding
- Acceptance criteria: AC-ase-12, AC-ase-10, AC-ase-11, AC-ase-13
- Allowed files (create/modify ONLY these):
  - docker/dev-vps/walkthrough-flow-deck.json
  - .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json
  - docker/dev-vps/README.md
- Done when: Roteiros sem passos de seed; `aioson browser:run` do `flow-deck-binding.json` verde no `docker/dev-vps` depois da integração com o Auth (AC-ase-12)
- Verification:
  - pnpm --filter @aioson-play-online/core prisma:migrate:dev` + `pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (AC-ase-10, AC-ase-11, AC-ase-13) + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado` (AC-ase-12) (CAP-ase-app-binding)

# Unit contract — auth-servico-embarcado / phase-4-backend

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 4-backend — wave 4 of 6
- Scope: CAP-ase-email-transport, CAP-ase-end-user-kit
- Capabilities: CAP-ase-email-transport, CAP-ase-end-user-kit
- Acceptance criteria: AC-ase-18, AC-ase-23, AC-ase-19, AC-ase-20, AC-ase-21, AC-ase-22
- Allowed files (create/modify ONLY these):
  - docker/dev-vps/provision.sh
  - docker/dev-vps/docker-compose.yml
  - .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json
- Done when: Serviço `mailpit` no compose e SMTP de teste no `.env` do Auth da simulação; roteiro do kit escrito e verde depois da integração (AC-ase-18 a AC-ase-23)
- Verification:
  - Auth `npm test && npm run test:integration` + migrations nos três providers (AC-ase-18, AC-ase-19, AC-ase-20, AC-ase-21) + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado (CAP-ase-end-user-kit)
  - Auth `npm test` (AC-ase-22) + smoke: reset na simulação aparece na caixa do Mailpit em `http://127.0.0.1:8025` (AC-ase-23) (CAP-ase-email-transport)

# Unit contract — auth-servico-embarcado / phase-5-backend

- Feature: auth-servico-embarcado
- Lane: backend (write paths: apps/core/src/auth-service/monitor.ts, apps/core/src/api/routers/auth-service.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/cli/services-factory.ts, apps/core/tests/api/auth-service-router.test.ts, apps/core/tests/auth-service/monitor.test.ts, scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml, .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json, .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json, apps/core/tests/lifecycle/install.test.ts)
- Phase: 5-backend — wave 5 of 6
- Scope: CAP-ase-sso-multidomain, CAP-ase-sdk-service-mode, CAP-ase-compat-preserved
- Capabilities: CAP-ase-sso-multidomain, CAP-ase-sdk-service-mode, CAP-ase-compat-preserved
- Acceptance criteria: AC-ase-27, AC-ase-16, AC-ase-17, AC-ase-24, AC-ase-25, AC-ase-26
- Allowed files (create/modify ONLY these):
  - .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json
  - .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json
  - apps/core/tests/lifecycle/install.test.ts
- Done when: `pnpm --filter @aioson-play-online/core test` verde com AC-ase-27 citado; os dois roteiros verdes depois da integração do SDK (AC-ase-16, AC-ase-17, AC-ase-24)
- Verification:
  - aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado` (AC-ase-16, AC-ase-17) (CAP-ase-sso-multidomain)
  - npm --prefix sdk run typecheck && npm --prefix sdk run build && npm --prefix sdk test` no Auth (AC-ase-24, AC-ase-25) + exemplo instalado a partir do pacote empacotado rodando contra o Auth da simulação + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json --url=http://127.0.0.1:3400 --slug=auth-servico-embarcado (CAP-ase-sdk-service-mode)
  - npm test` na raiz do Play Online + Auth `npm test` + `npm --prefix sdk test` (AC-ase-26, AC-ase-27) + smoke: app embedded da Phase 6 instala e autentica como antes (CAP-ase-compat-preserved)
