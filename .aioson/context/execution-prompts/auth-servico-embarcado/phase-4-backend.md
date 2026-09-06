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

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-18 | CAP-ase-end-user-kit | [aioson-auth]` Cada projeto tem páginas hospedadas de entrar, registrar (quando a política permite), esqueci a senha, redefinir senha, perfil, troca de senha, 2FA e sessões ativas, alcançáveis por URL própria do projeto, com textos em pt-BR | teste de integração das rotas + smoke no browser (walkthrough) |
| AC-ase-19 | CAP-ase-end-user-kit | [aioson-auth]` Ativar 2FA exige um código válido antes de ligar e entrega recovery codes exibidos uma vez; um recovery code usado deixa de valer; desativar exige código ou recovery code | teste de integração de `TwoFactorAction` + walkthrough |
| AC-ase-20 | CAP-ase-end-user-kit | [aioson-auth]` A página de sessões lista as sessões ativas com dispositivo e último uso; "sair das outras" revoga as demais e mantém a atual; a sessão revogada falha no próximo pedido | teste de integração de revogação + walkthrough |
| AC-ase-21 | CAP-ase-end-user-kit | [aioson-auth]` Login, registro e recuperação respondem em conteúdo e tempo uniformes para e-mail existente e inexistente; tentativas excedidas recebem bloqueio temporário. Cumpre RULE-ase-08 | teste de integração (uniformidade e rate-limit) |
| AC-ase-22 | CAP-ase-email-transport | [aioson-auth]` Com SMTP configurado no gerenciador, "esqueci a senha" envia link com token de uso único e TTL, e um projeto com verificação exige o link antes do primeiro acesso completo; sem SMTP, o formulário informa que a recuperação é feita pelo operador, e o operador gera no gerenciador um link de redefinição de uso único com TTL para entregar por fora. Cumpre RULE-ase-09 | teste de integração com transporte simulado + smoke no `docker/dev-vps` com o servidor SMTP de teste |
| AC-ase-23 | CAP-ase-email-transport | [play-online]` O `docker/dev-vps` sobe um servidor SMTP de teste com caixa de entrada visível e o Auth da simulação já sai configurado para ele; um reset na simulação aparece nessa caixa | smoke no `docker/dev-vps |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-ase-end-user-kit | 4 | .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json | Auth `npm test && npm run test:integration` + migrations nos três providers (AC-ase-18, AC-ase-19, AC-ase-20, AC-ase-21) + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado |
| CAP-ase-email-transport | 4 | docker/dev-vps/provision.sh, docker/dev-vps/docker-compose.yml | Auth `npm test` (AC-ase-22) + smoke: reset na simulação aparece na caixa do Mailpit em `http://127.0.0.1:8025` (AC-ase-23) |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-ase-end-user-kit | create | .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json | Registrar, 2FA, recovery code, sessões, redefinir senha no `docker/dev-vps` (AC-ase-18 a AC-ase-21) |
| CAP-ase-email-transport | modify | docker/dev-vps/provision.sh | Grava `SMTP_HOST=mailpit`, `SMTP_PORT=1025` e remetente de teste no `.env` do Auth da simulação (AC-ase-23) |
| CAP-ase-email-transport | modify | docker/dev-vps/docker-compose.yml | Serviço `mailpit` (porta 8025 exposta), `AIOSON_SEED_ALLOWED=1` só aqui, variáveis do segundo apex de teste |

## Plan section for this phase (from the plan)

## Phase 4 — Kit do usuário final e e-mail opcional

- CAP/AC: CAP-ase-end-user-kit (AC-ase-18, AC-ase-19, AC-ase-20, AC-ase-21), CAP-ase-email-transport (AC-ase-22, AC-ase-23)
- Repositórios: `[aioson-auth]` (kit, mailer, telas) e `[play-online]` (compose com `mailpit`, `provision.sh`, roteiro)
- User-visible outcome: em `auth.dominio.com` cada projeto tem páginas de entrar, registrar por política, esqueci e redefinir senha, verificação de e-mail, perfil, troca de senha, 2FA com recovery codes e sessões ativas com "sair das outras"; com SMTP configurado o reset chega por link e a verificação funciona; sem SMTP o formulário informa que a recuperação é pelo operador e o gerenciador gera o link de uso único; na simulação, o e-mail aparece na caixa do Mailpit.
- Implementation: (1) schema + migrations nos três providers do Auth; (2) `TwoFactorAction` (recovery codes), `AuthAction` (política, verificação, sessão com `user_agent` e `last_used_at`), `AccountAction`; (3) rotas em `auth.ts` e `rbac.ts`, `recovery-link` em `admin-bindings.ts`; (4) `mailer.ts` com `nodemailer`, `settings.ts` `POST /test`; (5) `AuthPage`, `AccountPage`, `AppManagementPage`, `SettingsPage` com tokens da identidade; (6) compose com `mailpit` e `provision.sh` gravando SMTP de teste; (7) testes e roteiro `end-user-kit.json`.
- Create/modify/reuse/retire: linhas Phase 4 do Capability Delivery Plan e do Implementation Delta; linhas de CAP-ase-end-user-kit e CAP-ase-email-transport da tabela cross-repo; reuso de `auth-rate-limit.ts`, `RecoveryToken`, `TokenRevocationAction`, `GlobalSettingsAction`, `crypto.ts`.
- Verification: no Auth migrations nos três providers + `npm run typecheck && npm run build && npm test && npm run test:integration`; `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado`; smoke da caixa do Mailpit.
- Done when: AC-ase-18 a AC-ase-23 observáveis; suítes do Auth verdes.

## Context contract

- Plan: .aioson/context/implementation-plan-auth-servico-embarcado.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-auth-servico-embarcado.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=docker/dev-vps/provision.sh,docker/dev-vps/docker-compose.yml,.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json --task="unit phase-4-backend of auth-servico-embarcado"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
