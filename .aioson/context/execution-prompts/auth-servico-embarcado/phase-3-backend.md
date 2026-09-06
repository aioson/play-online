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

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-10 | CAP-ase-app-binding | [play-online]` Instalar um app pelo Catálogo ou pelo Repositório cria o vínculo com `Authorization` do dono e a origem pública do domínio do app; o `.env` traz `VITE_AIOSON_AUTH_URL` e `VITE_AIOSON_AUTH_BINDING_ID` não vazios; o detalhe do app mostra "vínculo com o Auth: ativo" | teste focado em `install-actions` e no passo de instalação (header enviado, valores não vazios) + smoke no `docker/dev-vps |
| AC-ase-11 | CAP-ase-app-binding | [play-online]` Sem sessão do dono, com o Auth fora ou com Bearer recusado, o passo "vínculo com o Auth" termina em erro com a causa e "tentar de novo"; a falha nunca é engolida | teste focado nos três caminhos de falha + smoke com o Auth parado |
| AC-ase-12 | CAP-ase-app-binding | [play-online]` O Flow Deck instalado do zero no `docker/dev-vps` serve `/config.json` com `authUrl` e `bindingId` não vazios e aceita o login de um operador criado no gerenciador, sem rodar `vps-seed-auth`; reiniciar o VPS e repetir o login funciona | smoke reproduzível no `docker/dev-vps` (walkthrough) |
| AC-ase-13 | CAP-ase-app-binding | [play-online]` Um app com `requires_auth_embedded` não recebe vínculo e continua com o contrato embedded; `vps-seed-auth` recusa rodar sem DEV ou TEST explícito. Cumpre RULE-ase-06 e RULE-ase-07 | teste focado no passo de instalação + teste do script de seed |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-ase-app-binding | 3 | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql, apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql, apps/core/src/api/routers/apps.ts, apps/panel/lib/install-actions.ts, apps/panel/lib/wizard-actions.ts, apps/panel/components/features/wizard/InstallWizardFlow.tsx, apps/panel/components/features/AuthBindingCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx, docker/dev-vps/walkthrough-flow-deck.json, .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json, docker/dev-vps/README.md, apps/panel/tests/lib/auth-binding-actions.test.ts, apps/panel/tests/lib/wizard-form-parity.test.ts | pnpm --filter @aioson-play-online/core prisma:migrate:dev` + `pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (AC-ase-10, AC-ase-11, AC-ase-13) + `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado` (AC-ase-12) |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-ase-app-binding | modify | apps/core/prisma/schema.prisma | App.authBindingId String?`, `App.authBindingStatus AuthBindingStatus?` (`active`, `failed`, `origin_pending`, `embedded`), valores novos de `AuditAction |
| CAP-ase-app-binding | modify | apps/core/prisma/schema.postgresql.prisma | Regenerado por `prisma:gen-postgres |
| CAP-ase-app-binding | create | apps/core/prisma/migrations/0019_app_auth_binding/migration.sql | DDL aditivo (colunas nullable, enum) |
| CAP-ase-app-binding | create | apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql | idem |
| CAP-ase-app-binding | create | apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql | idem |
| CAP-ase-app-binding | modify | apps/core/src/api/routers/apps.ts | apps.setAuthBinding` (grava id e status, audita) e `apps.get` devolve o vínculo |
| CAP-ase-app-binding | modify | apps/panel/lib/install-actions.ts | Passo `auth_binding` usa `auth-service-client` com Bearer, origem do hostname do app, falha visível com causa, persiste via `apps.setAuthBinding`; `requires_auth_embedded` pula o vínculo |
| CAP-ase-app-binding | modify | apps/panel/lib/wizard-actions.ts | No step de auth do wizard (hostname já conhecido) cria o vínculo e a origem com o cliente e injeta `VITE_AIOSON_AUTH_BINDING_ID` nos envs antes de `start_install`; falha bloqueia o avanço com "tentar de novo" |
| CAP-ase-app-binding | modify | apps/panel/components/features/wizard/InstallWizardFlow.tsx | Step de auth mostra resultado do vínculo (ativo ou erro com causa) e o botão de tentar de novo |
| CAP-ase-app-binding | create | apps/panel/components/features/AuthBindingCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx | Criar o card com o estado do vínculo (ativo, falhou com causa, origem pendente, embedded) e "recriar vínculo", e renderizá-lo na página do detalhe (modificação da página existente) |
| CAP-ase-app-binding | modify | docker/dev-vps/walkthrough-flow-deck.json | Passos de seed removidos; login com operador criado no gerenciador via handoff |
| CAP-ase-app-binding | create | .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json | Instalar Flow Deck → `/config.json` com `authUrl` e `bindingId` → login sem seed → reiniciar → login (AC-ase-12) |
| CAP-ase-app-binding | modify | docker/dev-vps/README.md | Sem seed no caminho normal; `AIOSON_SEED_ALLOWED` só para depuração |
| CAP-ase-app-binding | create | apps/panel/tests/lib/auth-binding-actions.test.ts | Header enviado, envs não vazios, três causas de falha visíveis, `requires_auth_embedded` pula, reinstalação idempotente, auditoria (AC-ase-10, AC-ase-11, AC-ase-13) |
| CAP-ase-app-binding | modify | apps/panel/tests/lib/wizard-form-parity.test.ts | Step de auth com vínculo criado ou erro |

## Plan section for this phase (from the plan)

## Phase 3 — Instalar cria o vínculo, e os domínios levam a origem ao Auth

- CAP/AC: CAP-ase-app-binding (AC-ase-10, AC-ase-11, AC-ase-12, AC-ase-13), CAP-ase-origin-sync (AC-ase-14, AC-ase-15)
- Repositórios: `[play-online]` (core, painel, simulação) e `[aioson-auth]` (criação idempotente com origens, SSO por vínculo)
- User-visible outcome: instalar pelo Catálogo ou pelo Repositório cria o vínculo e a origem com o Bearer do dono; o detalhe do app mostra "vínculo com o Auth: ativo" ou o erro com causa e "recriar"; o Flow Deck instalado do zero serve `/config.json` preenchido e aceita login de um operador criado no gerenciador, sem seed; vincular um segundo domínio em Domínios faz o login por ele funcionar; com o Auth fora, o domínio fica com "origem não registrada" e "Recuperar conexão" refaz o backfill.
- Implementation: (1) migration `0019` (colunas em `App`, valores de `AuditAction`) nas três pastas + `prisma:gen-postgres`; (2) `apps.setAuthBinding`; (3) `install-actions.ts` e `wizard-actions.ts` usando `auth-service-client.ts` (`createBinding` idempotente com origem), falha visível, `requires_auth_embedded` pula; (4) no Auth, `admin-bindings.ts` idempotente por slug com `allowed_origins`; (5) `domain-actions.ts` chama `updateBindingOrigins` após bind e unbind e expõe `backfillAuthOrigins` (ligado ao "Recuperar conexão" da Fase 1); (6) no Auth, `sso-redirect.ts` + `sso.ts` aceitam origens do vínculo; (7) `AuthBindingCard` no detalhe, estados em `DomainConnectFlow` e `domains/page.tsx`, step de auth do wizard; (8) walkthrough do Flow Deck sem seed e roteiro de QA; (9) harness: `RG-migrate` passa a incluir `pnpm --filter @aioson-play-online/core prisma:migrate:deploy` em banco descartável e `RG-smoke` acrescenta `flow-deck-binding.json`.
- Create/modify/reuse/retire: linhas Phase 3 do Capability Delivery Plan e do Implementation Delta; linhas de CAP-ase-app-binding e CAP-ase-origin-sync da tabela cross-repo; reuso de `PUT /:bindingId/origins`, `proxy.bind` e `proxy.unbind`, `DnsStatusBadge`, padrão de card do detalhe.
- Verification: `pnpm --filter @aioson-play-online/core prisma:migrate:dev && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test`; `npm run test:integration` no Auth; `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`; smoke com segundo domínio e com o Auth parado.
- Done when: AC-ase-10 a AC-ase-15 observáveis; walkthrough do Flow Deck verde sem `vps-seed-auth`.

## Context contract

- Plan: .aioson/context/implementation-plan-auth-servico-embarcado.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-auth-servico-embarcado.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/prisma/schema.prisma,apps/core/prisma/schema.postgresql.prisma,apps/core/prisma/migrations/0019_app_auth_binding/migration.sql,apps/core/prisma/migrations-mysql/0019_app_auth_binding/migration.sql,apps/core/prisma/migrations-postgresql/0019_app_auth_binding/migration.sql,apps/core/src/api/routers/apps.ts --task="unit phase-3-backend of auth-servico-embarcado"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
