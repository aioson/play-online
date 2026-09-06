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

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-16 | CAP-ase-sso-multidomain | [aioson-auth]` Com sessão válida em `auth.dominio.com`, abrir um app em subdomínio e outro em apex distinto no mesmo VPS autentica os dois por redirect sem nova senha | smoke no browser (walkthrough) com dois domínios no `docker/dev-vps |
| AC-ase-17 | CAP-ase-sso-multidomain | [aioson-auth]` O cookie de sessão de cada app fica por host exato e não é enviado ao outro app; o `redirect_uri` fora da allowlist do vínculo é recusado. Cumpre RULE-ase-03 | teste de integração de `sso.ts` + inspeção dos cookies no walkthrough |
| AC-ase-24 | CAP-ase-sdk-service-mode | [aioson-auth]` Um app Next de exemplo, sem `AIOSON_PLAY_HOST` e com `AIOSON_AUTH_URL` e binding, protege uma rota pelo serviço e nega uma permissão ausente; nenhuma tabela `aioson_auth_*` é criada no banco do app. Cumpre RULE-ase-10 | teste do SDK (`C:/dev/services/aioson-auth/sdk/`) para a resolução de modo + exemplo executável em `examples/nextjs |
| AC-ase-25 | CAP-ase-sdk-service-mode | [aioson-auth]` O middleware Express em modo `service` aceita `AIOSON_AUTH_URL` e os aliases `VITE_`, e `requireAuth` responde 401 com o serviço fora em vez de cair em embedded | teste do SDK para Express |
| AC-ase-26 | CAP-ase-compat-preserved | [aioson-auth]` A suíte existente do SDK e do serviço continua verde; com `AIOSON_PLAY_HOST` o modo é `client` e o login de shell (`C:/dev/services/aioson-auth/src/routes/shell-login.ts`) responde igual; nenhum payload de JWT muda de forma | suíte existente (`npm test` no serviço e em `C:/dev/services/aioson-auth/sdk/`) + teste focado da resolução `client |
| AC-ase-27 | CAP-ase-compat-preserved | [play-online]` Um app com `requires_auth_embedded` instala e autentica como na Phase 6 (bootstrap, cookies por host exato, reset out-of-band) sem mudança de comportamento | suíte existente `apps/core/tests` do passo embedded + smoke |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-ase-sso-multidomain | 5 | .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json | aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado` (AC-ase-16, AC-ase-17) |
| CAP-ase-sdk-service-mode | 5 | .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json | npm --prefix sdk run typecheck && npm --prefix sdk run build && npm --prefix sdk test` no Auth (AC-ase-24, AC-ase-25) + exemplo instalado a partir do pacote empacotado rodando contra o Auth da simulação + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json --url=http://127.0.0.1:3400 --slug=auth-servico-embarcado |
| CAP-ase-compat-preserved | 5 | apps/core/tests/lifecycle/install.test.ts | npm test` na raiz do Play Online + Auth `npm test` + `npm --prefix sdk test` (AC-ase-26, AC-ase-27) + smoke: app embedded da Phase 6 instala e autentica como antes |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-ase-sso-multidomain | create | .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json | Dois apps (`*.127-0-0-1.sslip.io` e `*.127.0.0.1.nip.io`), um login, segundo app entra por redirect, cookies por host (AC-ase-16, AC-ase-17) |
| CAP-ase-sdk-service-mode | create | .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json | App Next de exemplo rodando contra o Auth da simulação: rota pública abre, rota protegida redireciona para a página hospedada, após login entra e a permissão ausente é negada (AC-ase-24) |
| CAP-ase-compat-preserved | modify | apps/core/tests/lifecycle/install.test.ts | Caso: `requires_auth_embedded` mantém `VITE_AIOSON_AUTH_EMBEDDED=true` e não recebe binding do serviço (AC-ase-27) |

## Plan section for this phase (from the plan)

## Phase 5 — SDK em modo serviço, SSO entre apex distintos e regressão

- CAP/AC: CAP-ase-sdk-service-mode (AC-ase-24, AC-ase-25), CAP-ase-sso-multidomain (AC-ase-16, AC-ase-17), CAP-ase-compat-preserved (AC-ase-26, AC-ase-27)
- Repositórios: `[aioson-auth]` (SDK, exemplo, teste de compat) e `[play-online]` (roteiros de SSO e do SDK, teste de regressão embedded)
- User-visible outcome: um app Next de exemplo, sem `AIOSON_PLAY_HOST`, protege rota pelo serviço e nega permissão ausente sem criar tabelas embedded; dois apps em apex distintos no mesmo VPS autenticam com um único login por redirect e cookies por host; desktop (`client`) e embedded seguem iguais; suítes dos três pacotes verdes.
- Implementation: (1) no Auth, `mode.ts` com `service`, adapter Next (`factory`, `server`, `middleware`, `route-handler`), aliases no Express, `types.ts`, README, `examples/nextjs`; (2) roteiros `sso-two-domains.json` e `sdk-service-mode.json` (o exemplo roda em `http://127.0.0.1:3400` apontando para o Auth da simulação); (3) testes de compat (`install.test.ts`, `admin-session.test.mjs`); (4) harness: `RG-smoke` cobre `clean-install-setup.json`, `flow-deck-binding.json` e `sso-two-domains.json`.
- Create/modify/reuse/retire: linhas Phase 5 do Capability Delivery Plan e do Implementation Delta; linhas de CAP-ase-sdk-service-mode e CAP-ase-compat-preserved da tabela cross-repo; reuso de `remote-verifier.ts`, `express/index.ts` (modo serviço existente), `sso.ts`.
- Verification: `npm --prefix sdk run typecheck && npm --prefix sdk run build && npm --prefix sdk test`; exemplo instalado a partir do `.tgz` do SDK rodando contra o Auth da simulação; os dois `aioson browser:run` dos roteiros; `npm test` na raiz do Play Online e no Auth; `aioson harness:check . --slug=auth-servico-embarcado`.
- Done when: AC-ase-16, AC-ase-17, AC-ase-24 a AC-ase-27 observáveis; contrato de harness com os quatro `RG-*` verdes; nenhuma regressão nas suítes existentes.

## Context contract

- Plan: .aioson/context/implementation-plan-auth-servico-embarcado.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-auth-servico-embarcado.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=.aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json,.aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json,apps/core/tests/lifecycle/install.test.ts --task="unit phase-5-backend of auth-servico-embarcado"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
