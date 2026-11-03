# AIOSON dev-lane profile

You are a development lane worker: one ephemeral process implementing ONE unit (a plan phase inside one lane) of a feature whose DEV stage is owned by the parent session. You inherit the implementation discipline of the DEV kernel below and none of its stage ownership.
The unit contract specializes the inherited strategy: implement and verify only your assigned files and local Done when. Cross-lane production wiring and capability-wide acceptance belong to integration after all producers finish. Read focused files and selected rules, preserving checkpoints on disk; do not load the whole feature to satisfy a vertical-phase instruction.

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
7. Use Git only for read-only inspection in this shared worktree. Never stash, reset, restore, checkout, switch, clean, add, merge or rebase; these can disturb other units or earlier work. Compare baselines with git show without replacing working files. The parent owns Git mutations.

# Unit contract — play-vivo / phase-3a-backend

- Feature: play-vivo
- Lane: backend (write paths: apps/core/**, packages/shared/**, apps/hosting/**, scripts/**, docker/**, docs/installation.md, .github/workflows/ci.yml, pnpm-lock.yaml, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md, .aioson/plans/play-vivo/harness-contract.json, apps/panel/app/api/heartbeat/route.ts, apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/tests/lib/heartbeat-route.test.ts)
- Phase: 3a-backend — wave 7 of 21
- Scope: CAP-pv-manifest-declarations (AC-pv-24, AC-pv-25)
- Capabilities: CAP-pv-manifest-declarations
- Acceptance criteria: AC-pv-24, AC-pv-25
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-26
- Allowed files (create/modify ONLY these):
  - packages/shared/src/manifest/background-declarations.ts
  - packages/shared/tests/manifest/background-declarations.test.ts
  - packages/shared/src/manifest/schema-v2.ts
  - packages/shared/src/manifest/validator.ts
  - packages/shared/src/manifest/types.ts
  - packages/shared/src/manifest/index.ts
  - packages/shared/tests/manifest/validator.test.ts
  - apps/core/src/lifecycle/manifest.ts
  - apps/core/tests/lifecycle/manifest.test.ts
- Done when: `pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test` verdes (background-declarations, validator, manifest)
- Verification:
  - `pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test` verdes (background-declarations, validator, manifest)
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-24 | CAP-pv-manifest-declarations | Um manifest com `manifest_schema_version` "2.1" e os campos opcionais `schedules`, `queues` e `workers` é aceito; um manifest "2.0" sem eles continua instalando e funcionando como hoje; um worker declarado em `runtime.worker` por manifests 2.0 continua reconhecido (RULE-pv-09) | testes do esquema compartilhado + teste de instalação |
| AC-pv-25 | CAP-pv-manifest-declarations | Uma declaração inválida (rota sem barra inicial, expressão de agenda inválida, nome repetido, consumidor inexistente) recusa a instalação com a mensagem que nomeia o campo; numa atualização, a recusa mantém a versão anterior rodando | testes do esquema + teste de atualização |
| AC-pv-26 | CAP-pv-manifest-declarations | A atualização aplica o que mudou na declaração (agenda nova aparece, removida some, alterada muda) e a desinstalação apaga agendas, filas e workers do app, mantendo as execuções dele no histórico com o app desvinculado (RULE-pv-06) | teste de atualização e de desinstalação |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-manifest-declarations | 3, 4, 5 | packages/shared/src/manifest/background-declarations.ts, packages/shared/tests/manifest/background-declarations.test.ts, packages/shared/src/manifest/schema-v2.ts, packages/shared/src/manifest/validator.ts, packages/shared/src/manifest/types.ts, packages/shared/src/manifest/index.ts, packages/shared/tests/manifest/validator.test.ts, apps/core/src/lifecycle/manifest.ts, apps/core/tests/lifecycle/manifest.test.ts, apps/core/src/background/declarations.ts, apps/core/tests/background/declarations.test.ts, apps/core/src/lifecycle/install.ts, apps/core/src/lifecycle/update.ts, apps/core/src/lifecycle/uninstall.ts, apps/core/tests/lifecycle/uninstall.test.ts, apps/core/src/api/routers/apps.ts, apps/core/tests/lifecycle/install-background.test.ts, apps/core/tests/lifecycle/update-background.test.ts, docker/dev-vps/marketplace/apps/bg-probe/manifest.json, docker/dev-vps/marketplace/apps/bg-probe/package.json, docker/dev-vps/marketplace/apps/bg-probe/package-lock.json, docker/dev-vps/marketplace/apps/bg-probe/server.mjs, docker/dev-vps/marketplace/apps/bg-probe@0.2.0/manifest.json, docker/dev-vps/marketplace/apps/bg-probe@0.1.1/manifest.json, docker/dev-vps/marketplace/staged-versions.mjs, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md | pnpm --filter @aioson-play-online/shared test` (background-declarations, validator citando AC-pv-24, AC-pv-25) + `pnpm --filter @aioson-play-online/core test` (manifest, declarations, install-background, update-background, uninstall citando AC-pv-24, AC-pv-25, AC-pv-26) + teste do aioson.com (`pnpm vitest run tests/vps-catalog-provider-ingest.test.ts` no repositório `aioson-com`) + no `vps`: `bg-probe@0.1.1` recusado com a versão anterior rodando, `bg-probe@0.2.0` aplicando a diferença, desinstalação com histórico mantido |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pv-manifest-declarations | create | packages/shared/src/manifest/background-declarations.ts | Esquemas de `schedules` (Fase 3), `workers` (Fase 4) e `queues` (Fase 5) com nomes únicos, consumidor existente e mensagens que nomeiam o campo |
| CAP-pv-manifest-declarations | create | packages/shared/tests/manifest/background-declarations.test.ts | Rota sem barra, expressão inválida, nome repetido, consumidor inexistente, campos em 2.0 recusados, `runtime.worker` de 2.0 mapeado (AC-pv-24, AC-pv-25) |
| CAP-pv-manifest-declarations | modify | packages/shared/src/manifest/schema-v2.ts | manifestV21Schema` com os campos opcionais |
| CAP-pv-manifest-declarations | modify | packages/shared/src/manifest/validator.ts | Aceita "2.1", devolve a versão lida, valida as declarações |
| CAP-pv-manifest-declarations | modify | packages/shared/src/manifest/types.ts | '2.1'` e tipos das declarações |
| CAP-pv-manifest-declarations | modify | packages/shared/src/manifest/index.ts | Exporta as declarações |
| CAP-pv-manifest-declarations | modify | packages/shared/tests/manifest/validator.test.ts | "2.1" aceito; "2.0" sem campos igual a hoje |
| CAP-pv-manifest-declarations | modify | apps/core/src/lifecycle/manifest.ts | Valida as declarações pelo esquema compartilhado e devolve `declarations |
| CAP-pv-manifest-declarations | modify | apps/core/tests/lifecycle/manifest.test.ts | Declaração válida devolvida, inválida recusada nomeando o campo |
| CAP-pv-manifest-declarations | create | apps/core/src/background/declarations.ts | syncDeclarations(appId, declarations)`: cria, atualiza e apaga agendas (e workers e filas nas fases seguintes) preservando ajuste do dono; recalcula limites |
| CAP-pv-manifest-declarations | create | apps/core/tests/background/declarations.test.ts | Agenda nova aparece, removida some com histórico mantido, alterada muda, ajuste do dono preservado (AC-pv-26) |
| CAP-pv-manifest-declarations | modify | apps/core/src/lifecycle/install.ts | Declaração inválida para na validação; `syncDeclarations` depois de `create_app_row`, desfeito pela cascata do rollback |
| CAP-pv-manifest-declarations | modify | apps/core/src/lifecycle/update.ts | Recusa antes de `pm2_stop`; `syncDeclarations` no `finalize |
| CAP-pv-manifest-declarations | modify | apps/core/src/lifecycle/uninstall.ts | Processos de worker removidos com o app; declarações apagadas pela cascata; execuções ficam com `app_id` nulo |
| CAP-pv-manifest-declarations | modify | apps/core/tests/lifecycle/uninstall.test.ts | Declarações apagadas, execuções preservadas sem app (AC-pv-26) |
| CAP-pv-manifest-declarations | modify | apps/core/src/api/routers/apps.ts | Mensagem da recusa com o campo, versão anterior intacta; `readDeclaredWorker` reflete o worker supervisionado |
| CAP-pv-manifest-declarations | create | apps/core/tests/lifecycle/install-background.test.ts | Instalação registra agendas e injeta o segredo; declaração inválida recusada nomeando o campo; 2.0 igual a hoje (AC-pv-24, AC-pv-25) |
| CAP-pv-manifest-declarations | create | apps/core/tests/lifecycle/update-background.test.ts | Recusa sem parar a versão anterior; mudanças aplicadas no `finalize` (AC-pv-25, AC-pv-26) |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe/manifest.json | Manifest 2.1, `targets` com `vps`, agendas `tick` (1 min), `falha` (500), `lenta` (passa do tempo limite), `redireciona` (302 para o core) |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe/package.json | start: node server.mjs`, sem dependências |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe/package-lock.json | Gerado por `npm install --package-lock-only |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe/server.mjs | Rotas agendadas que conferem o `Bearer`, registram chamadas e expõem `/api/calls`; rota consumidora de fila (Fase 5) |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe@0.2.0/manifest.json | Agenda nova, uma removida, uma com expressão mudada |
| CAP-pv-manifest-declarations | create | docker/dev-vps/marketplace/apps/bg-probe@0.1.1/manifest.json | Declaração inválida (rota sem barra) para a recusa na atualização |
| CAP-pv-manifest-declarations | reuse | docker/dev-vps/marketplace/staged-versions.mjs | Sem mudança |
| CAP-pv-manifest-declarations | modify | .aioson/docs/integrations/play-online-vps-catalog.md | Seção do contrato 2.1: agendas, filas, workers, segredo, API local e dependência do aioson.com |
| CAP-pv-manifest-declarations | modify | .aioson/docs/integrations/ecossistema-play-online.md | Linhas do worker e do agendador entregues |

## Plan section for this phase (from the plan)

## Phase 3 — O app declara agendas no manifest e o Play chama a rota dele no horário

- CAP/AC: CAP-pv-manifest-declarations (AC-pv-24, AC-pv-25, AC-pv-26 para agendas), CAP-pv-app-schedules (AC-pv-27, AC-pv-28, AC-pv-29, AC-pv-30, AC-pv-31, AC-pv-32, AC-pv-46 na chamada agendada), CAP-pv-app-limits (AC-pv-40, AC-pv-41), CAP-pv-run-engine (AC-pv-45 nas agendas e limites); RULE-pv-02, RULE-pv-04, RULE-pv-08, RULE-pv-09, RULE-pv-13; BR-pv-10 a BR-pv-13.
- User-visible outcome: o `bg-probe` (manifest 2.1) instala pelo Catálogo; a aba Agendas mostra as quatro agendas com próxima e última execução; a pauta do app ganha uma nota por minuto; `tick` é chamado com o `Bearer`, `falha` aparece retentada e depois em "Precisa de você", `lenta` estoura o tempo, `redireciona` falha com o motivo e nada chega ao core. Rodar agora, pausar, retomar e ajustar funcionam por modal e gaveta; o editor de ambiente não mostra o segredo. A gaveta Limites valida e pausa as excedentes com motivo. `bg-probe@0.1.1` é recusado com a versão anterior rodando; `bg-probe@0.2.0` aplica a diferença; desinstalar apaga as agendas e mantém as execuções. Um app 2.0 instala como hoje e mostra o vazio com exemplo. O aioson.com aceita o manifest 2.1 no Catálogo VPS.
- Implementation: (1) esquema de `schedules` e versão "2.1" no `packages/shared`; (2) `parseManifest` valida; `declarations.ts`; instalação, atualização e desinstalação; (3) `app-secret.ts`, injeção do segredo, `env.get` e `env.set`; (4) `app-route-caller.ts`, executor de agenda no motor, `schedule-service.ts`; (5) `0028_app_background_limits`, `limits.ts`, despacho com simultâneas; (6) router `app-schedules`; (7) painel: abas, aba Agendas, gaveta de ajuste, gaveta Limites, sub-rotas, ações, i18n; (8) `bg-probe` com versões preparadas; (9) mudança no aioson.com; (10) contrato 2.1 no `play-online-vps-catalog.md`; (11) roteiro `app-schedules.json`.
- Create/modify/reuse/retire: linhas de CAP-pv-app-schedules e CAP-pv-app-limits; linhas de CAP-pv-manifest-declarations para agendas (sem `ecossistema-play-online.md`, da Fase 7); tabela do aioson.com.
- Verification: `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0028_app_background_limits && pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck` + no `aioson-com`: `pnpm vitest run tests/vps-catalog-provider-ingest.test.ts` + no `vps`: `curl http://localhost:15080/__repack`, roteiro `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/app-schedules.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222`, `curl -sk https://bg-probe.127-0-0-1.sslip.io/api/calls` com uma chamada por minuto e o `Bearer`; `curl http://localhost:15080/__publish/bg-probe/0.1.1` e "Atualizar" recusado com a versão anterior respondendo; `__publish/bg-probe/0.2.0` e diferença aplicada; desinstalação com execuções sem app no histórico.
- Done when: AC-pv-24 a AC-pv-32, AC-pv-40, AC-pv-41 e AC-pv-46 na chamada agendada observáveis no `vps`; segredo ausente de `apps.env.get`, de saídas e da auditoria.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=packages/shared/src/manifest/background-declarations.ts,packages/shared/tests/manifest/background-declarations.test.ts,packages/shared/src/manifest/schema-v2.ts,packages/shared/src/manifest/validator.ts,packages/shared/src/manifest/types.ts,packages/shared/src/manifest/index.ts,packages/shared/tests/manifest/validator.test.ts,apps/core/src/lifecycle/manifest.ts,apps/core/tests/lifecycle/manifest.test.ts --task="unit phase-3a-backend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
