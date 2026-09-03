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

# Unit contract — project-deploy-channel / phase-1-backend

- Feature: project-deploy-channel
- Lane: backend (write paths: apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts, apps/panel/app/api/deliveries/route.ts, apps/panel/tests/lib/deliveries-route.test.ts)
- Phase: 1-backend — wave 1 of 4
- Scope: CAP-pdc-project-registration, CAP-pdc-push-signal
- Capabilities: CAP-pdc-project-registration, CAP-pdc-push-signal
- Acceptance criteria: AC-pdc-01, AC-pdc-02, AC-pdc-03, AC-pdc-04
- Allowed files (create/modify ONLY these):
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/migrations/0017_delivery_channel/migration.sql
  - apps/core/prisma/migrations/0018_pending_delivery/migration.sql
  - apps/core/src/api/routers/deploy.ts
  - apps/core/src/delivery/pending-delivery-store.ts
  - apps/core/tests/api/delivery-channel.test.ts
  - apps/core/tests/delivery/pending-delivery-store.test.ts
- Done when: `pnpm --filter @aioson-play-online/core test` verde, com IF-001 e IF-002 servidos e AC-pdc-01, AC-pdc-02, AC-pdc-03 e AC-pdc-04 citados nos testes
- Verification:
  - pnpm --filter @aioson-play-online/core test` citando AC-pdc-01, AC-pdc-02 e AC-pdc-16, mais habilitar o canal no painel real do dev-vps num app `github (CAP-pdc-project-registration)
  - npm test` citando AC-pdc-03 e AC-pdc-04, mais três requisições reais na rota pública do dev-vps com o card listando as três (CAP-pdc-push-signal)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pdc-01 | CAP-pdc-project-registration | O dono habilita o canal no detalhe de um app `installSource: github`; a partir daí o app aparece com o card Deploy e passa a receber entregas do repositório que a instalação já gravou em `gitRepoUrl` e `gitBranch` (RULE-pdc-11) | teste automatizado do ato de habilitar + smoke no ambiente simulado |
| AC-pdc-02 | CAP-pdc-project-registration | Um push para repositório sem canal habilitado não cadastra nada, não cria pendência e não vincula workspace; a entrega é descartada com registro auditável (RULE-pdc-11) | teste automatizado do caminho de recusa, afirmando que nenhuma linha nasce |
| AC-pdc-03 | CAP-pdc-push-signal | Três pushes sem publicação intermediária produzem uma pendência que lista os três, na ordem em que chegaram, e não apenas o último (RULE-pdc-02) | teste automatizado sobre o estado acumulado |
| AC-pdc-04 | CAP-pdc-push-signal | Uma entrega repetida pelo mesmo `deliveryId` não duplica a pendência | teste automatizado citando a deduplicação existente de `WebhookEvent |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pdc-project-registration | 1, 3 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/src/api/routers/deploy.ts, apps/panel/lib/deploy-actions.ts, apps/core/tests/api/delivery-channel.test.ts | pnpm --filter @aioson-play-online/core test` citando AC-pdc-01, AC-pdc-02 e AC-pdc-16, mais habilitar o canal no painel real do dev-vps num app `github |
| CAP-pdc-push-signal | 2 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/delivery/pending-delivery-store.ts, apps/panel/app/api/deliveries/route.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/panel/tests/lib/deliveries-route.test.ts | npm test` citando AC-pdc-03 e AC-pdc-04, mais três requisições reais na rota pública do dev-vps com o card listando as três |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pdc-project-registration | modify | apps/core/prisma/schema.prisma | Marcador de canal habilitado em `App` com a data em que foi ligado. Aditivo: app sem canal fica idêntico ao de hoje |
| CAP-pdc-project-registration | create | apps/core/prisma/migrations/0017_delivery_channel/migration.sql | Colunas aditivas do marcador de canal |
| CAP-pdc-project-registration | modify | apps/core/src/api/routers/deploy.ts | Fase 1: habilitar o canal e ler o estado, recusando `installSource: marketplace`. Fase 3: publicar a entrega pendente, consumindo no desfecho e nunca ao disparar |
| CAP-pdc-project-registration | modify | apps/panel/lib/deploy-actions.ts | Fase 1: ação de habilitar e leitura do estado. Fase 3: ação de publicar a entrega pendente |
| CAP-pdc-project-registration | create | apps/core/tests/api/delivery-channel.test.ts | Habilitar, recusar app de Catálogo, e habilitar duas vezes sem duplicar |
| CAP-pdc-push-signal | modify | apps/core/prisma/schema.prisma | Modelo da entrega pendente ligado a `App`, com commit, autor, mensagem, exigência de migrate e referência do artefato |
| CAP-pdc-push-signal | create | apps/core/prisma/migrations/0018_pending_delivery/migration.sql | Tabela da entrega pendente |
| CAP-pdc-push-signal | create | apps/core/src/delivery/pending-delivery-store.ts | Acumular preservando as anteriores, deduplicar pela entrega, e consumir só no desfecho |
| CAP-pdc-push-signal | create | apps/panel/app/api/deliveries/route.ts | A rota pública que recebe o sinal, valida a assinatura e recusa repositório sem canal habilitado |
| CAP-pdc-push-signal | create | apps/core/tests/delivery/pending-delivery-store.test.ts | Três entregas acumulam na ordem, a repetida não duplica, e nada é consumido fora do desfecho |
| CAP-pdc-push-signal | create | apps/panel/tests/lib/deliveries-route.test.ts | Assinatura inválida e repositório sem canal não escrevem linha nenhuma |

## Plan section for this phase (from the plan)

## Phase 1 — o dono liga o canal e o card aparece

- **CAP/AC:** CAP-pdc-project-registration, CAP-pdc-project-surface; AC-pdc-01,
  AC-pdc-02, AC-pdc-12, AC-pdc-15, AC-pdc-16; BR-pdc-01, BR-pdc-11, BR-pdc-13
- **User-visible outcome:** no detalhe de um app instalado pelo GitHub, o dono
  encontra a oferta de ligar o canal. Ligado, o card Deploy passa a ocupar a
  posição que o card Atualizar ocupa para o Catálogo, dizendo que está em dia.
  Num app de Catálogo nada muda.
- **Implementation:** marcador de canal em `App` com migration aditiva;
  procedimentos de habilitar e de ler o estado, recusando `marketplace`; ação no
  painel; o card com os estados sem entrega, nascido no piso do protótipo. Nesta
  fase o @dev também escreve
  `.aioson/plans/project-deploy-channel/harness-contract.json` com os quatro
  critérios `RG-*` de gate de runtime, semeados por
  `aioson harness:init . --slug=project-deploy-channel`.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/app/(panel)/apps/[slug]/page.tsx`,
  `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`;
  create `apps/core/prisma/migrations/0017_delivery_channel/migration.sql`,
  `apps/panel/components/features/DeployChannelCard.tsx`,
  `apps/core/tests/api/delivery-channel.test.ts`,
  `apps/panel/tests/lib/deploy-channel-card.test.ts`
- **Verification:** `npm test`; depois `docker compose exec vps vps-provision` e
  habilitar o canal pelo painel real; `aioson verify:artifact --kind=visual
  --runtime` contra o piso registrado em
  `.aioson/context/features/project-deploy-channel/visual-evidence.json`
- **Done when:** um app `github` mostra o card em dia depois de habilitado, um
  app `marketplace` não ganha card nenhum, e a medição visual não regride o piso
  do protótipo

## Context contract

- Plan: .aioson/context/implementation-plan-project-deploy-channel.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-project-deploy-channel.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/prisma/schema.prisma,apps/core/prisma/migrations/0017_delivery_channel/migration.sql,apps/core/prisma/migrations/0018_pending_delivery/migration.sql,apps/core/src/api/routers/deploy.ts,apps/core/src/delivery/pending-delivery-store.ts,apps/core/tests/api/delivery-channel.test.ts,apps/core/tests/delivery/pending-delivery-store.test.ts --task="unit phase-1-backend of project-deploy-channel"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
