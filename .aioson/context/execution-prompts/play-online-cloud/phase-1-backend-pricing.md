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

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-04 | CAP-cloud-catalog-free-account | Conta gratuita vê no Catálogo a lista completa elegível a VPS com marcação FREE/PAID e o direito por app por linha; o estado (d) de AC-refound-09 passa a ser por app e o 403 de catálogo deixa de existir (RULE-cloud-02); um app FREE instala sem nenhuma assinatura; os demais estados de AC-refound-09 permanecem. `target_repo: aioson-com` (listagem) e `aioson-play-online` (estados) | testes focados da função real de consulta e do estado por linha; smoke no painel real com conta gratuita |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-cloud-catalog-free-account | 1 | apps/panel/lib/aioson-com-client.ts, apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/catalog-states.test.ts, apps/panel/components/features/CatalogAppCard.tsx, apps/panel/app/(panel)/install/page.tsx, apps/panel/lib/wizard-actions.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/install-wizard/install-runner.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0020_app_catalog_pricing/migration.sql, apps/core/prisma/migrations-mysql/0020_app_catalog_pricing/migration.sql, apps/core/prisma/migrations-postgresql/0020_app_catalog_pricing/migration.sql, apps/core/src/lifecycle/install.ts, apps/core/tests/lifecycle/install.test.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | pnpm --filter @aioson-play-online/panel test` (catalog-states citando AC-cloud-04) + `pnpm --filter @aioson-play-online/core prisma:migrate:dev` (0020) + `pnpm --filter @aioson-play-online/core test` + smoke no painel real com conta gratuita: lista completa FREE/PAID, FREE instala até `running`, PAID sem assinatura mostra "Assine para instalar" |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-cloud-catalog-free-account | modify | apps/panel/lib/aioson-com-client.ts | Linha ganha `pricing` (`free`\|`paid`), `entitlement` (`not_required`\|`active`\|`missing`\|`expired`) e `subscribeUrl`; 403 deixa de ser estado próprio e cai em `unavailable` com mensagem (RULE-cloud-02) |
| CAP-cloud-catalog-free-account | modify | apps/panel/tests/lib/aioson-com-client.test.ts | Campos novos normalizados; 403 → `unavailable |
| CAP-cloud-catalog-free-account | modify | apps/panel/tests/lib/catalog-states.test.ts | Estado (d) passa a ser por linha (`entitlement: missing`); `forbidden` removido; paridade das chaves novas |
| CAP-cloud-catalog-free-account | modify | apps/panel/components/features/CatalogAppCard.tsx | Badge FREE/PAID; PAID com `missing`/`expired` mostra "Assine para instalar" (link externo `subscribeUrl`) no lugar de "Instalar"; FREE e PAID `active` instalam |
| CAP-cloud-catalog-free-account | modify | apps/panel/app/(panel)/install/page.tsx | Remove o ramo `forbidden`; passa `pricing`/`entitlement`/`subscribeUrl` ao card |
| CAP-cloud-catalog-free-account | modify | apps/panel/lib/wizard-actions.ts | Recebe `pricing` e o encaminha a `installWizard.create |
| CAP-cloud-catalog-free-account | modify | apps/core/src/install-wizard/wizard-router.ts | Input `create` += `pricing` opcional, guardado na sessão |
| CAP-cloud-catalog-free-account | modify | apps/core/src/install-wizard/install-runner.ts | Passa `catalogPricing` da sessão ao `install() |
| CAP-cloud-catalog-free-account | modify | apps/core/prisma/schema.prisma | App.catalogPricing String? @db.VarChar(8)` (`free`\|`paid`) |
| CAP-cloud-catalog-free-account | modify | apps/core/prisma/schema.postgresql.prisma | Regenerado (`prisma:gen-postgres`) |
| CAP-cloud-catalog-free-account | create | apps/core/prisma/migrations/0020_app_catalog_pricing/migration.sql | Coluna nullable aditiva |
| CAP-cloud-catalog-free-account | create | apps/core/prisma/migrations-mysql/0020_app_catalog_pricing/migration.sql | idem |
| CAP-cloud-catalog-free-account | create | apps/core/prisma/migrations-postgresql/0020_app_catalog_pricing/migration.sql | idem |
| CAP-cloud-catalog-free-account | modify | apps/core/src/lifecycle/install.ts | catalogPricing?` opcional gravado na linha do app; nada mais muda nos 13 passos |
| CAP-cloud-catalog-free-account | modify | apps/core/tests/lifecycle/install.test.ts | Caso: campo ausente mantém comportamento; presente é gravado |
| CAP-cloud-catalog-free-account | modify | apps/panel/i18n/messages/pt-BR.json | Chaves FREE/PAID, "Assine para instalar", estado por linha; `catalog.forbidden.*` removido |
| CAP-cloud-catalog-free-account | modify | apps/panel/i18n/messages/en.json | idem pt-BR |

## Plan section for this phase (from the plan)

## Phase 1 — O Catálogo cobra por app, não por plano

- CAP/AC: CAP-cloud-entitlement-download (AC-cloud-01, AC-cloud-02), CAP-cloud-catalog-free-account (AC-cloud-04), CAP-cloud-app-subscription (AC-cloud-03, `target_repo: aioson-com`); RULE-cloud-01, RULE-cloud-02, RULE-cloud-09; BR-cloud-01 a BR-cloud-06.
- User-visible outcome: no painel real, uma conta gratuita abre "Instalar do Catálogo" e vê a lista completa elegível a VPS com FREE/PAID marcados e o direito por app por linha; um app FREE instala até `running`; um PAID sem assinatura mostra "Assine para instalar" com saída para o aioson.com; ao tentar baixar sem direito, com identidade recusada, com o aioson.com fora ou com assinatura vencida, a instalação e a atualização mostram quatro estados textualmente distintos e nada é baixado; o 403 de catálogo deixa de existir. Na conta aioson.com o cliente assina e cancela um app e o Catálogo reflete na consulta seguinte.
- Implementation: (1) `aioson-com`: rota de download sob `/api/aioson-play` com gate por app, listagem sem gate por plano com `pricing`/`entitlement`/`subscribe_url`, `lib/app-entitlements.ts`, assinatura por app com Stripe Checkout e webhook, botões no dashboard; (2) core: `downloadTarball` com Bearer, caminho novo e razões separadas; `prepare` e `updateFromMarketplace` recebem `ownerBearer` e devolvem resultado tipado; `catalogPricing` atravessa sessão do wizard → `InstallInput` → linha do app (migration `0020`); (3) painel: actions resolvem o Bearer e mapeiam os quatro estados; `normalizeCatalogEntry` com os campos novos; card com badge e "Assine para instalar"; `update-availability` com `subscription_expired`; i18n nos dois locales; (4) marketplace simulado espelha as rotas e os modos de falha; (5) `.aioson/docs/integrations/play-online-vps-catalog.md` atualizado com o contrato de download e os campos novos.
- Create/modify/reuse/retire: conforme as linhas Phase 1 do Implementation Delta e do Cross-repository delta; reuso: `owner-bearer.ts`, `internal-api.ts`, `redactBearer`, `getCatalogArtifactDownload`, `grantPaidAppAccess`, `AppSubscription`/`AppLicense`.
- Verification: `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm --filter @aioson-play-online/core prisma:migrate:dev && pnpm typecheck` + `npm test` em `C:/dev/aioson-com` + smoke produção-path no `docker/dev-vps` com o marketplace simulado alternando `list`, `paid_missing`, `paid_expired`, `identity_rejected` e `dead`: Catálogo, instalação e atualização mostram cada estado; FREE instala até `running`.
- Done when: AC-cloud-01, AC-cloud-02, AC-cloud-03 e AC-cloud-04 observáveis pelo caminho normal; nenhum download acontece sem `Authorization`; nenhum estado aparece como falha genérica nem catálogo vazio; suíte completa verde.

## Context contract

- Plan: .aioson/context/implementation-plan-play-online-cloud.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-online-cloud.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/prisma/schema.prisma,apps/core/prisma/schema.postgresql.prisma,apps/core/prisma/migrations/0020_app_catalog_pricing/migration.sql,apps/core/prisma/migrations-mysql/0020_app_catalog_pricing/migration.sql,apps/core/prisma/migrations-postgresql/0020_app_catalog_pricing/migration.sql,apps/core/src/lifecycle/install.ts,apps/core/tests/lifecycle/install.test.ts --task="unit phase-1-backend-pricing of play-online-cloud"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
