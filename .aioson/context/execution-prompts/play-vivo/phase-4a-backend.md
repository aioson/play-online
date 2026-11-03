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

# Unit contract — play-vivo / phase-4a-backend

- Feature: play-vivo
- Lane: backend (write paths: apps/core/**, packages/shared/**, apps/hosting/**, scripts/**, docker/**, docs/installation.md, .github/workflows/ci.yml, pnpm-lock.yaml, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md, .aioson/plans/play-vivo/harness-contract.json, apps/panel/app/api/heartbeat/route.ts, apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/tests/lib/heartbeat-route.test.ts)
- Phase: 4a-backend — wave 13 of 21
- Scope: CAP-pv-app-workers, CAP-pv-manifest-declarations (AC-pv-24, AC-pv-26)
- Capabilities: CAP-pv-app-workers, CAP-pv-manifest-declarations
- Acceptance criteria: AC-pv-24, AC-pv-26
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-25, AC-pv-37, AC-pv-38, AC-pv-39
- Allowed files (create/modify ONLY these):
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0029_background_workers/migration.sql
  - apps/core/prisma/migrations-mysql/0029_background_workers/migration.sql
  - apps/core/prisma/migrations-postgresql/0029_background_workers/migration.sql
  - apps/core/tests/migrations/play-vivo-migrations-contract.test.ts
  - packages/shared/src/manifest/background-declarations.ts
  - apps/core/src/background/declarations.ts
- Done when: `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0029_background_workers && pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test` verdes
- Verification:
  - `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0029_background_workers && pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test` verdes
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-24 | CAP-pv-manifest-declarations | Um manifest com `manifest_schema_version` "2.1" e os campos opcionais `schedules`, `queues` e `workers` é aceito; um manifest "2.0" sem eles continua instalando e funcionando como hoje; um worker declarado em `runtime.worker` por manifests 2.0 continua reconhecido (RULE-pv-09) | testes do esquema compartilhado + teste de instalação |
| AC-pv-25 | CAP-pv-manifest-declarations | Uma declaração inválida (rota sem barra inicial, expressão de agenda inválida, nome repetido, consumidor inexistente) recusa a instalação com a mensagem que nomeia o campo; numa atualização, a recusa mantém a versão anterior rodando | testes do esquema + teste de atualização |
| AC-pv-26 | CAP-pv-manifest-declarations | A atualização aplica o que mudou na declaração (agenda nova aparece, removida some, alterada muda) e a desinstalação apaga agendas, filas e workers do app, mantendo as execuções dele no histórico com o app desvinculado (RULE-pv-06) | teste de atualização e de desinstalação |
| AC-pv-37 | CAP-pv-app-workers | O worker declarado sobe sem abrir porta quando o app inicia, para quando o app para, e é reiniciado pelo PM2 quando cai | teste focado do wrapper + smoke com o atendimento no bench |
| AC-pv-38 | CAP-pv-app-workers | Com 5 reinícios em 60 s, o worker fica "parado por crash-loop", a fila consumida por ele mostra "worker fora" e "Precisa de você" ganha o item de decisão (RULE-pv-07) | teste focado da política alimentada por reinícios reais |
| AC-pv-39 | CAP-pv-app-workers | A aba Workers mostra comando, memória, reinícios e estado; "Reiniciar" ou "Religar" e "Parar" pedem confirmação; "Logs" abre as últimas linhas do worker | smoke de browser no painel real |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-manifest-declarations | 3, 4, 5 | packages/shared/src/manifest/background-declarations.ts, packages/shared/tests/manifest/background-declarations.test.ts, packages/shared/src/manifest/schema-v2.ts, packages/shared/src/manifest/validator.ts, packages/shared/src/manifest/types.ts, packages/shared/src/manifest/index.ts, packages/shared/tests/manifest/validator.test.ts, apps/core/src/lifecycle/manifest.ts, apps/core/tests/lifecycle/manifest.test.ts, apps/core/src/background/declarations.ts, apps/core/tests/background/declarations.test.ts, apps/core/src/lifecycle/install.ts, apps/core/src/lifecycle/update.ts, apps/core/src/lifecycle/uninstall.ts, apps/core/tests/lifecycle/uninstall.test.ts, apps/core/src/api/routers/apps.ts, apps/core/tests/lifecycle/install-background.test.ts, apps/core/tests/lifecycle/update-background.test.ts, docker/dev-vps/marketplace/apps/bg-probe/manifest.json, docker/dev-vps/marketplace/apps/bg-probe/package.json, docker/dev-vps/marketplace/apps/bg-probe/package-lock.json, docker/dev-vps/marketplace/apps/bg-probe/server.mjs, docker/dev-vps/marketplace/apps/bg-probe@0.2.0/manifest.json, docker/dev-vps/marketplace/apps/bg-probe@0.1.1/manifest.json, docker/dev-vps/marketplace/staged-versions.mjs, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md | pnpm --filter @aioson-play-online/shared test` (background-declarations, validator citando AC-pv-24, AC-pv-25) + `pnpm --filter @aioson-play-online/core test` (manifest, declarations, install-background, update-background, uninstall citando AC-pv-24, AC-pv-25, AC-pv-26) + teste do aioson.com (`pnpm vitest run tests/vps-catalog-provider-ingest.test.ts` no repositório `aioson-com`) + no `vps`: `bg-probe@0.1.1` recusado com a versão anterior rodando, `bg-probe@0.2.0` aplicando a diferença, desinstalação com histórico mantido |
| CAP-pv-app-workers | 4 | apps/core/src/background/worker-supervisor.ts, apps/core/src/api/routers/app-workers.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/src/api/server-boot.ts, apps/core/src/pm2-wrapper/client.ts, apps/core/src/pm2-wrapper/ecosystem-builder.ts, apps/core/src/pm2-wrapper/wrapper.ts, apps/core/src/lifecycle/restart.ts, apps/core/src/api/log-reader.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0029_background_workers/migration.sql, apps/core/prisma/migrations-mysql/0029_background_workers/migration.sql, apps/core/prisma/migrations-postgresql/0029_background_workers/migration.sql, apps/core/tests/migrations/play-vivo-migrations-contract.test.ts, packages/shared/src/manifest/background-declarations.ts, apps/core/src/background/declarations.ts, apps/core/tests/background/worker-supervisor.test.ts, apps/core/tests/pm2-wrapper/ecosystem-builder.test.ts, apps/core/tests/pm2-wrapper/wrapper.test.ts, apps/core/tests/lifecycle/restart.test.ts, apps/core/tests/api/log-reader.test.ts, apps/core/tests/api/app-workers-router.test.ts, apps/core/src/pm2-wrapper/crash-policy.ts, apps/panel/components/features/background/AppWorkersTab.tsx, apps/panel/components/features/background/WorkerLogsDialog.tsx, apps/panel/lib/background-actions.ts, apps/panel/components/features/background/AttentionBlock.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/app-workers-tab.test.ts, docker/dev-vps/marketplace/apps/bg-probe/worker.mjs, docker/dev-vps/marketplace/apps/bg-probe/manifest.json, .aioson/qa/walkthroughs/play-vivo/app-workers.json | node apps/core/scripts/harness-migrate-fresh.mjs --expect=0029_background_workers` + `pnpm --filter @aioson-play-online/core test` (worker-supervisor, ecosystem-builder, wrapper, restart, log-reader, app-workers-router citando AC-pv-37, AC-pv-38, AC-pv-39) + `pnpm --filter @aioson-play-online/panel test` (app-workers-tab) + no `vps`: `pm2 list` com o worker sem porta, parar o app para o worker, arquivo `crash` leva a crash-loop em 60 s e ao item de "Precisa de você", roteiro `app-workers.json |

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
| CAP-pv-app-workers | create | apps/core/src/background/worker-supervisor.ts | Assina o barramento, alimenta a política com saídas não pedidas dos workers, para e marca `crash_loop`, audita; `startWorkers`, `stopWorkers`, `restart`, `stop`, `start`, `keepStopped`, `logs`, `list` com memória e reinícios |
| CAP-pv-app-workers | create | apps/core/src/api/routers/app-workers.ts | appWorkers.list`, `restart`, `stop`, `start`, `keepStopped`, `logs` com auditoria |
| CAP-pv-app-workers | modify | apps/core/src/api/routers/_root.ts | appWorkers: appWorkersRouter |
| CAP-pv-app-workers | modify | apps/core/src/api/services.ts | workerSupervisor` no grafo e no `LifecycleRestart |
| CAP-pv-app-workers | modify | apps/core/src/api/server-boot.ts | workerSupervisor.watch()` na subida e encerramento no desligamento |
| CAP-pv-app-workers | modify | apps/core/src/pm2-wrapper/client.ts | onProcessEvent` por `launchBus`; `memoryBytes` de `monit.memory |
| CAP-pv-app-workers | modify | apps/core/src/pm2-wrapper/ecosystem-builder.ts | Principal mais um processo por worker sem `PORT`, `max_memory_restart` da declaração, logs do worker; reescrita de ambiente em todos |
| CAP-pv-app-workers | modify | apps/core/src/pm2-wrapper/wrapper.ts | Espera só a porta do principal; `remove` leva os workers |
| CAP-pv-app-workers | modify | apps/core/src/lifecycle/restart.ts | Para e sobe os workers desejados junto com o app |
| CAP-pv-app-workers | modify | apps/core/src/api/log-reader.ts | process` opcional para o worker |
| CAP-pv-app-workers | modify | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | BackgroundWorker` (`background_workers`) com estado desejado, estado e motivo |
| CAP-pv-app-workers | create | apps/core/prisma/migrations/0029_background_workers/migration.sql, apps/core/prisma/migrations-mysql/0029_background_workers/migration.sql, apps/core/prisma/migrations-postgresql/0029_background_workers/migration.sql | Tabela com `Cascade` para `apps`, reverso no cabeçalho |
| CAP-pv-app-workers | create | apps/core/tests/migrations/play-vivo-migrations-contract.test.ts | 0029` nos três conjuntos |
| CAP-pv-app-workers | create | packages/shared/src/manifest/background-declarations.ts | workers` e mapeamento do `runtime.worker` de 2.0 |
| CAP-pv-app-workers | create | apps/core/src/background/declarations.ts | Workers criados, removidos e alterados |
| CAP-pv-app-workers | create | apps/core/tests/background/worker-supervisor.test.ts | Cinco saídas em 60 s param o worker e marcam `crash_loop` com auditoria; parada pedida não conta; religar zera; manter parado (AC-pv-38) |
| CAP-pv-app-workers | modify | apps/core/tests/pm2-wrapper/ecosystem-builder.test.ts | Worker sem `PORT`, com memória e logs próprios; reescrita em todos (AC-pv-37) |
| CAP-pv-app-workers | modify | apps/core/tests/pm2-wrapper/wrapper.test.ts | Prontidão só do principal; remoção dos workers |
| CAP-pv-app-workers | modify | apps/core/tests/lifecycle/restart.test.ts | Parar o app para os workers; subir sobe os desejados e não o que está em `crash_loop` (AC-pv-37) |
| CAP-pv-app-workers | modify | apps/core/tests/api/log-reader.test.ts | Log do worker |
| CAP-pv-app-workers | create | apps/core/tests/api/app-workers-router.test.ts | Ações com auditoria; logs do worker; sem autenticação recusado (AC-pv-39, AC-pv-45) |
| CAP-pv-app-workers | reuse | apps/core/src/pm2-wrapper/crash-policy.ts | Sem mudança |
| CAP-pv-app-workers | create | apps/panel/components/features/background/AppWorkersTab.tsx | Linhas por id com comando, memória, reinícios e estado; reiniciar, religar e parar com confirmação; logs; montada na sub-rota `apps/panel/app/(panel)/apps/[slug]/workers/page.tsx |
| CAP-pv-app-workers | create | apps/panel/components/features/background/WorkerLogsDialog.tsx | Últimas linhas do worker em `Dialog`, aberto também pelo item de "Precisa de você" |
| CAP-pv-app-workers | create | apps/panel/lib/background-actions.ts | Ações dos workers |
| CAP-pv-app-workers | create | apps/panel/components/features/background/AttentionBlock.tsx | Item "parou" com "Religar", "Manter parado" e "Ver logs"; a confirmação de religar diz que o Play para de novo se cair outra vez |
| CAP-pv-app-workers | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | background.workers.* |
| CAP-pv-app-workers | create | apps/panel/tests/lib/app-workers-tab.test.ts | Colunas, modais com confirmar e cancelar, logs, estados (AC-pv-39, AC-pv-42) |
| CAP-pv-app-workers | create | docker/dev-vps/marketplace/apps/bg-probe/worker.mjs | Worker estável que consome a fila (Fase 5) e cai em laço quando existe o arquivo `crash` no diretório de dados |
| CAP-pv-app-workers | create | docker/dev-vps/marketplace/apps/bg-probe/manifest.json | workers` com `probe-worker |
| CAP-pv-app-workers | create | .aioson/qa/walkthroughs/play-vivo/app-workers.json | Worker rodando, crash-loop, "Precisa de você", ver logs, religar, manter parado |

## Plan section for this phase (from the plan)

## Phase 4 — O worker declarado sobe com o app, cai em crash-loop sob controle e o dono decide pelo painel

- CAP/AC: CAP-pv-app-workers (AC-pv-37, AC-pv-38, AC-pv-39), CAP-pv-attention (AC-pv-21 para worker parado), CAP-pv-manifest-declarations (AC-pv-24 no `runtime.worker` de 2.0, AC-pv-26 para workers), CAP-pv-run-engine (AC-pv-45 nos workers); RULE-pv-04, RULE-pv-05, RULE-pv-07; BR-pv-14, BR-pv-16.
- User-visible outcome: o `bg-probe` com `workers` sobe o `probe-worker` sem porta junto com o app; parar o app para o worker; matar o worker faz o PM2 reiniciá-lo. Com o arquivo `crash`, cinco quedas em 60 s param o worker: a aba Workers mostra "parado por crash-loop" e "Precisa de você" mostra "probe-worker parou" com "Religar", "Manter parado" e "Ver logs"; a confirmação de religar avisa que o Play para de novo se cair outra vez; "Manter parado" tira o item.
- Implementation: (1) `0029_background_workers`; (2) esquema `workers` e mapeamento de `runtime.worker`; sincronização de workers; (3) `client.ts` com barramento e memória, `ecosystem-builder.ts` e `wrapper.ts` com workers, `restart.ts`, `log-reader.ts`; (4) `worker-supervisor.ts` e `watch()` no boot; (5) router `app-workers`; (6) painel: aba Workers, diálogo de logs, item de atenção, sub-rota, i18n; (7) `worker.mjs` e manifest do `bg-probe`; (8) roteiro `app-workers.json`.
- Create/modify/reuse/retire: linhas de CAP-pv-app-workers.
- Verification: `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0029_background_workers && pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck` + no `vps`: `pm2 list` com `bg-probe.worker.probe-worker` online e sem porta (`ss -ltnp`), `play-online stop bg-probe` parando os dois, arquivo `crash` criado e crash-loop em até 60 s, roteiro `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/app-workers.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222`; auditoria com `crash_loop_triggered`.
- Done when: AC-pv-37 a AC-pv-39 e o item de worker de AC-pv-21 observáveis no `vps`.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/prisma/schema.prisma,apps/core/prisma/schema.postgresql.prisma,apps/core/prisma/migrations/0029_background_workers/migration.sql,apps/core/prisma/migrations-mysql/0029_background_workers/migration.sql,apps/core/prisma/migrations-postgresql/0029_background_workers/migration.sql,apps/core/tests/migrations/play-vivo-migrations-contract.test.ts,packages/shared/src/manifest/background-declarations.ts,apps/core/src/background/declarations.ts --task="unit phase-4a-backend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
