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

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-05 | CAP-ase-secure-bootstrap | [aioson-auth]` Numa instalação limpa, sem owner, só `/setup`, `/health` e `/ready` respondem sem Bearer do dono; rotas administrativas sem Bearer válido devolvem "aguardando setup"; nenhuma credencial default funciona. Cumpre RULE-ase-01 | teste de integração sobre `createApp()` + smoke de instalação limpa |
| AC-ase-06 | CAP-ase-secure-bootstrap | [aioson-auth]` A primeira requisição com Bearer válido do dono, seja o handoff ou a criação de um vínculo, cria o owner sem senha local; o handoff abre sessão administrativa em cookie HttpOnly, Secure e SameSite; duas tentativas simultâneas não criam dois owners. Cumpre RULE-ase-01 | teste de integração com concorrência (handoff e vínculo em paralelo) + smoke pelo painel |
| AC-ase-07 | CAP-ase-secure-bootstrap | [aioson-auth]` Toda mutação administrativa autenticada por cookie exige token CSRF; sem ele, 403; o Bearer administrativo legado continua aceito por uma versão e é registrado como depreciado | teste de integração das rotas administrativas |
| AC-ase-28 | CAP-ase-secure-bootstrap | [aioson-auth]` As telas de setup e de handoff, e as páginas hospedadas novas, usam os tokens da identidade do projeto e funcionam com movimento reduzido e por teclado, com foco visível; telas do gerenciador não tocadas ficam como estão. Cumpre RULE-ase-12 | smoke visual das telas novas + inspeção de foco e movimento reduzido |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-ase-secure-bootstrap | 2 | scripts/install.sh, docker/dev-vps/seed-auth.sh, .aioson/plans/auth-servico-embarcado/harness-contract.json, .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json | Auth: `npm run typecheck && npm run build && npm test && npm run test:integration` (AC-ase-05, AC-ase-06, AC-ase-07, AC-ase-28) + migrations nos três providers; `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-ase-secure-bootstrap | modify | scripts/install.sh | write_auth_env` grava `AUTH_SETUP_TOKEN_HASH` e `AUTH_MANAGED_BY=play`; o instalador imprime o token uma vez |
| CAP-ase-secure-bootstrap | modify | docker/dev-vps/seed-auth.sh | Recusa rodar sem `AIOSON_SEED_ALLOWED=1` (exportado só pelo compose de simulação) |
| CAP-ase-secure-bootstrap | create | .aioson/plans/auth-servico-embarcado/harness-contract.json | aioson harness:init` + critérios `RG-build`, `RG-migrate`, `RG-boot`, `RG-smoke` e C1–C4 (Fase 2 autora; Fase 3 estende `RG-migrate` ao core; Fase 5 estende `RG-smoke`) |
| CAP-ase-secure-bootstrap | create | .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json | Instalação limpa mostra "aguardando setup" em Serviços; nenhuma credencial default entra; primeiro handoff abre a lista de Apps (AC-ase-05, AC-ase-06) |

## Plan section for this phase (from the plan)

## Phase 2 — Bootstrap seguro e handoff do dono para o gerenciador

- CAP/AC: CAP-ase-secure-bootstrap (AC-ase-05, AC-ase-06, AC-ase-07, AC-ase-28), CAP-ase-owner-handoff (AC-ase-08, AC-ase-09, AC-ase-30)
- Repositórios: `[aioson-auth]` (bootstrap, principal, sessão, consumo do handoff, telas) e `[play-online]` (cliente do Auth, action de handoff, instalador, seed, harness, roteiro)
- User-visible outcome: uma instalação limpa não aceita credencial nenhuma e a página Serviços mostra "aguardando setup"; "Abrir gerenciador" leva à lista de Apps sem login, com cookie HttpOnly e sem Bearer no browser; sem HTTPS o botão fica desabilitado com aviso; o instalador imprime o token de setup uma vez; o seed recusa rodar fora da simulação.
- Implementation: (1) schema + migrations nos três providers do Auth; (2) `SetupAction`, `ManagementSessionAction`, `csrf.ts`, `validateManagementPrincipal`; (3) `app.ts`: gate de setup, guardas em `settings`, `bindings`, `admin-bindings`, `admin`; (4) `admin-dashboard-context.ts` consome → sessão (completa setup se não há owner; 426 sem HTTPS); (5) cliente do Auth: `SetupPage`, `management-fetch`, `dashboard-owner-context` sem storage, `owner-fetch` delegando, `App.tsx`, tokens da identidade em `index.css`; (6) painel: `auth-service-client.ts` (`issueHandoffCode` com `resolveOwnerBearer`), `openAuthManager` em `auth-service-actions.ts`, botão no card com gate HTTPS; (7) `install.sh` (token de setup, `AUTH_MANAGED_BY=play`) e `seed-auth.sh` (gate); (8) `aioson harness:init . --slug=auth-servico-embarcado` e critérios: `RG-build` (`pnpm build` + `npm run build` no Auth), `RG-migrate` (Auth `prisma migrate deploy` em banco descartável; core entra na Fase 3), `RG-boot` (`npm run smoke:boot` no Auth + painel em `https://play.127-0-0-1.sslip.io`), `RG-smoke` (`clean-install-setup.json`; Fases 3 e 5 acrescentam os outros roteiros), C1–C4 (arquivos do plano existem, typecheck dos dois repos, suíte do Auth, suíte do painel); (9) roteiro `clean-install-setup.json`.
- Create/modify/reuse/retire: linhas Phase 2 do Capability Delivery Plan e do Implementation Delta; linhas de CAP-ase-secure-bootstrap e CAP-ase-owner-handoff da tabela cross-repo; reuso de `validateOwnerBearer`, emissão e TTL do handoff, `crypto.ts`, `auth-rate-limit.ts`, `owner-bearer.ts`.
- Verification: no Auth `npm run db:build-schema && npx prisma migrate dev` (sqlite, mysql, postgresql) + `npm run typecheck && npm run build && npm test && npm run test:integration`; no painel `pnpm --filter @aioson-play-online/panel test`; `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`; inspeção de cookies e storage no browser.
- Done when: AC-ase-05 a AC-ase-09, AC-ase-28 e AC-ase-30 observáveis; contrato de harness escrito e `aioson harness:check . --slug=auth-servico-embarcado` executa os critérios disponíveis.

## Context contract

- Plan: .aioson/context/implementation-plan-auth-servico-embarcado.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-auth-servico-embarcado.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=scripts/install.sh,docker/dev-vps/seed-auth.sh,.aioson/plans/auth-servico-embarcado/harness-contract.json,.aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json --task="unit phase-2-backend of auth-servico-embarcado"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
