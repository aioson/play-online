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

# Unit contract — project-deploy-channel / phase-2-backend

- Feature: project-deploy-channel
- Lane: backend (write paths: apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts, apps/panel/app/api/deliveries/route.ts, apps/panel/tests/lib/deliveries-route.test.ts)
- Phase: 2-backend — wave 2 of 4
- Scope: CAP-pdc-staged-deploy, CAP-pdc-push-signal
- Capabilities: CAP-pdc-staged-deploy, CAP-pdc-push-signal
- Acceptance criteria: AC-pdc-07, AC-pdc-09, AC-pdc-14, AC-pdc-17, AC-pdc-03, AC-pdc-04
- Allowed files (create/modify ONLY these):
  - apps/core/src/delivery/artifact-fetcher.ts
  - apps/core/src/lifecycle/deploy.ts
  - apps/panel/app/api/deliveries/route.ts
  - apps/core/tests/lifecycle/deploy-artifact.test.ts
  - apps/panel/tests/lib/deliveries-route.test.ts
- Done when: `npm test` verde, com artefato íntegro publicando, corrompido não publicando, assinatura inválida recusada, e AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17 citados
- Verification:
  - npm test` citando AC-pdc-03 e AC-pdc-04, mais três requisições reais na rota pública do dev-vps com o card listando as três (CAP-pdc-push-signal)
  - pnpm --filter @aioson-play-online/core test` citando AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17, mais publicar de verdade no dev-vps com o app servindo a versão nova (CAP-pdc-staged-deploy)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pdc-03 | CAP-pdc-push-signal | Três pushes sem publicação intermediária produzem uma pendência que lista os três, na ordem em que chegaram, e não apenas o último (RULE-pdc-02) | teste automatizado sobre o estado acumulado |
| AC-pdc-04 | CAP-pdc-push-signal | Uma entrega repetida pelo mesmo `deliveryId` não duplica a pendência | teste automatizado citando a deduplicação existente de `WebhookEvent |
| AC-pdc-07 | CAP-pdc-staged-deploy | Publicar em produção deixa o app servindo a versão nova e zera a pendência apenas quando o pipeline conclui; o card passa a contar dali em diante (RULE-pdc-01) | teste automatizado do caminho feliz e do caminho que falha no meio + smoke no ambiente simulado |
| AC-pdc-09 | CAP-pdc-staged-deploy | Um deploy que falha preserva a pendência inteira e exibe a causa; o projeto não é apresentado como publicado | teste automatizado do caminho de falha |
| AC-pdc-14 | CAP-pdc-staged-deploy | O artefato é verificado por checksum antes de publicar em qualquer ambiente, e um artefato cuja verificação falha não é publicado: a pendência permanece e a falha é atribuída à verificação, não ao app (RULE-pdc-09) | teste automatizado com artefato íntegro e artefato corrompido |
| AC-pdc-17 | CAP-pdc-staged-deploy | Enquanto a publicação está em curso o card entra no estado `loading` que o protótipo marca, a ação de publicar fica indisponível, e a pendência só é consumida no desfecho, nunca ao disparar (RULE-pdc-01) | teste automatizado sobre o estado em andamento + smoke no ambiente simulado |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pdc-push-signal | 2 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/delivery/pending-delivery-store.ts, apps/panel/app/api/deliveries/route.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/panel/tests/lib/deliveries-route.test.ts | npm test` citando AC-pdc-03 e AC-pdc-04, mais três requisições reais na rota pública do dev-vps com o card listando as três |
| CAP-pdc-staged-deploy | 3 | apps/core/src/lifecycle/deploy.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts | pnpm --filter @aioson-play-online/core test` citando AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17, mais publicar de verdade no dev-vps com o app servindo a versão nova |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pdc-push-signal | modify | apps/core/prisma/schema.prisma | Modelo da entrega pendente ligado a `App`, com commit, autor, mensagem, exigência de migrate e referência do artefato |
| CAP-pdc-push-signal | create | apps/core/prisma/migrations/0018_pending_delivery/migration.sql | Tabela da entrega pendente |
| CAP-pdc-push-signal | create | apps/core/src/delivery/pending-delivery-store.ts | Acumular preservando as anteriores, deduplicar pela entrega, e consumir só no desfecho |
| CAP-pdc-push-signal | create | apps/panel/app/api/deliveries/route.ts | A rota pública que recebe o sinal, valida a assinatura e recusa repositório sem canal habilitado |
| CAP-pdc-push-signal | create | apps/core/tests/delivery/pending-delivery-store.test.ts | Três entregas acumulam na ordem, a repetida não duplica, e nada é consumido fora do desfecho |
| CAP-pdc-push-signal | create | apps/panel/tests/lib/deliveries-route.test.ts | Assinatura inválida e repositório sem canal não escrevem linha nenhuma |
| CAP-pdc-staged-deploy | modify | apps/core/src/lifecycle/deploy.ts | Origem de artefato como alternativa ao `git_pull`, preservando build, restart e healthcheck intactos. RULE-pdc-09 impede usar o `git_pull` neste canal |
| CAP-pdc-staged-deploy | create | apps/core/src/delivery/artifact-fetcher.ts | Baixar o artefato da entrega e verificar o checksum antes de extrair |
| CAP-pdc-staged-deploy | create | apps/core/tests/lifecycle/deploy-artifact.test.ts | Artefato íntegro publica, corrompido não publica, e falha no meio preserva a pendência |

## Plan section for this phase (from the plan)

## Phase 2 — uma entrega chega e vira pendência

- **CAP/AC:** CAP-pdc-push-signal; AC-pdc-03, AC-pdc-04, AC-pdc-05; BR-pdc-02,
  BR-pdc-10
- **User-visible outcome:** depois de um push sinalizado, o card lista o que
  entrou desde a última publicação em produção, com autor, mensagem e data, as
  mais recentes com o total e um controle para ver as demais.
- **Implementation:** modelo da entrega pendente com migration aditiva; loja que
  acumula preservando as anteriores e deduplica pela entrega; rota pública no
  painel que valida a assinatura e recusa repositório sem canal habilitado.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/core/prisma/migrations/0018_pending_delivery/migration.sql`,
  `apps/core/src/delivery/pending-delivery-store.ts`,
  `apps/panel/app/api/deliveries/route.ts`,
  `apps/core/tests/delivery/pending-delivery-store.test.ts`,
  `apps/panel/tests/lib/deliveries-route.test.ts`
- **Verification:** `npm test`; depois três requisições reais na rota pública do
  dev-vps sem publicação entre elas, com o card listando as três na ordem
- **Done when:** três entregas aparecem acumuladas, a repetida não duplica, e um
  push para repositório sem canal não escreve linha nenhuma

## Context contract

- Plan: .aioson/context/implementation-plan-project-deploy-channel.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-project-deploy-channel.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/src/delivery/artifact-fetcher.ts,apps/core/src/lifecycle/deploy.ts,apps/panel/app/api/deliveries/route.ts,apps/core/tests/lifecycle/deploy-artifact.test.ts,apps/panel/tests/lib/deliveries-route.test.ts --task="unit phase-2-backend of project-deploy-channel"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
