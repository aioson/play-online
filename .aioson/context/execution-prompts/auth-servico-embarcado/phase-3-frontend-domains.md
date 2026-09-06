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

# Unit contract — auth-servico-embarcado / phase-3-frontend-domains

- Feature: auth-servico-embarcado
- Lane: frontend (write paths: apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/tests/lib/nav-active-state.test.ts, apps/panel/app/(panel)/services/page.tsx, apps/panel/components/features/AuthServiceCard.tsx, apps/panel/components/features/AuthServiceRestartDialog.tsx, apps/panel/lib/auth-service-actions.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/auth-service-actions.test.ts, apps/panel/lib/auth-service-client.ts, apps/panel/tests/lib/auth-service-client.test.ts, apps/panel/lib/install-actions.ts, apps/panel/lib/wizard-actions.ts, apps/panel/components/features/wizard/InstallWizardFlow.tsx, apps/panel/components/features/AuthBindingCard.tsx, apps/panel/tests/lib/auth-binding-actions.test.ts, apps/panel/tests/lib/wizard-form-parity.test.ts, apps/panel/lib/domain-actions.ts, apps/panel/components/features/DomainConnectFlow.tsx, apps/panel/app/(panel)/domains/page.tsx, apps/panel/tests/lib/domain-actions.test.ts)
- Phase: 3-frontend-domains — wave 3 of 6
- Scope: CAP-ase-origin-sync
- Capabilities: CAP-ase-origin-sync
- Acceptance criteria: AC-ase-14, AC-ase-15
- Allowed files (create/modify ONLY these):
  - apps/panel/lib/domain-actions.ts
  - apps/panel/components/features/DomainConnectFlow.tsx
  - apps/panel/app/(panel)/domains/page.tsx
  - apps/panel/tests/lib/domain-actions.test.ts
- Done when: `pnpm --filter @aioson-play-online/panel test` verde contra IF-ase-05 simulado, com AC-ase-14 e AC-ase-15 citados
- Verification:
  - pnpm --filter @aioson-play-online/panel test` + Auth `npm run test:integration` (AC-ase-14, AC-ase-15) + smoke: vincular segundo domínio no `docker/dev-vps` e entrar por ele (CAP-ase-origin-sync)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-14 | CAP-ase-origin-sync | [play-online]` Vincular um segundo domínio a um app com vínculo registra a origem e o redirect no Auth; entrar pelo novo domínio funciona sem edição manual; remover o domínio retira a origem e o login por ele passa a ser recusado. Cumpre RULE-ase-03 | teste focado no ciclo de vida de `AppDomain` chamando o Auth simulado + smoke com dois domínios no `docker/dev-vps |
| AC-ase-15 | CAP-ase-origin-sync | [play-online]` Com o Auth fora, a operação de domínio conclui no Caddy e o painel mostra "origem não registrada no Auth" com "tentar de novo"; "Recuperar conexão" em Serviços refaz o backfill de todos os domínios vinculados | teste focado no caminho de falha e no backfill + smoke |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-ase-origin-sync | 3 | apps/panel/lib/domain-actions.ts, apps/panel/components/features/DomainConnectFlow.tsx, apps/panel/app/(panel)/domains/page.tsx, apps/panel/tests/lib/domain-actions.test.ts | pnpm --filter @aioson-play-online/panel test` + Auth `npm run test:integration` (AC-ase-14, AC-ase-15) + smoke: vincular segundo domínio no `docker/dev-vps` e entrar por ele |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-ase-origin-sync | modify | apps/panel/lib/domain-actions.ts | Após `proxy.bind` e `proxy.unbind` (e troca de esquema) chama `updateBindingOrigins`; falha marca `origin_pending` e devolve estado; `backfillAuthOrigins` para "Recuperar conexão" |
| CAP-ase-origin-sync | modify | apps/panel/components/features/DomainConnectFlow.tsx | Estado "origem não registrada no Auth" com "tentar de novo" |
| CAP-ase-origin-sync | modify | apps/panel/app/(panel)/domains/page.tsx | Indicador de origem pendente por domínio |
| CAP-ase-origin-sync | modify | apps/panel/tests/lib/domain-actions.test.ts | Origem enviada ao vincular e remover, Auth fora → `origin_pending`, backfill (AC-ase-14, AC-ase-15) |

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
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/panel/lib/domain-actions.ts,apps/panel/components/features/DomainConnectFlow.tsx,apps/panel/app/(panel)/domains/page.tsx,apps/panel/tests/lib/domain-actions.test.ts --task="unit phase-3-frontend-domains of auth-servico-embarcado"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
