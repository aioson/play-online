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

# Unit contract — play-vivo / phase-7-backend

- Feature: play-vivo
- Lane: backend (write paths: apps/core/**, packages/shared/**, apps/hosting/**, scripts/**, docker/**, docs/installation.md, .github/workflows/ci.yml, pnpm-lock.yaml, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md, .aioson/plans/play-vivo/harness-contract.json, apps/panel/app/api/heartbeat/route.ts, apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/tests/lib/heartbeat-route.test.ts)
- Phase: 7-backend — wave 21 of 21
- Scope: CAP-pv-runs-screen, CAP-pv-run-engine, CAP-pv-manifest-declarations (AC-pv-49)
- Capabilities: CAP-pv-runs-screen, CAP-pv-run-engine, CAP-pv-manifest-declarations
- Acceptance criteria: AC-pv-49
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-08, AC-pv-09, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-14, AC-pv-19, AC-pv-20, AC-pv-22, AC-pv-23, AC-pv-24, AC-pv-25, AC-pv-26, AC-pv-42, AC-pv-43, AC-pv-44, AC-pv-45
- Allowed files (create/modify ONLY these):
  - apps/core/scripts/seed-background-runs.mjs
  - .aioson/plans/play-vivo/harness-contract.json
  - apps/core/scripts/harness-smoke-play-vivo.mjs
  - .aioson/docs/integrations/ecossistema-play-online.md
- Done when: `pnpm typecheck && pnpm build && pnpm test` verdes; `aioson harness:check . --slug=play-vivo` passa; AC-pv-49 medido em até 2 s
- Verification:
  - `pnpm typecheck && pnpm build && pnpm test` verdes; `aioson harness:check . --slug=play-vivo` passa; AC-pv-49 medido em até 2 s
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-08 | CAP-pv-run-engine | Toda agenda vencida gera exatamente uma execução por minuto, com estado, início, duração, tentativa e saída registrados no banco | teste focado do motor (deduplicação por minuto) |
| AC-pv-09 | CAP-pv-run-engine | Reiniciar o core com uma execução rodando não perde nada: ela aparece como falha por interrupção e é retentada pela política; as agendas que venceram durante a parada seguem a política de execução perdida (RULE-pv-01) | teste de integração com reinício + smoke no bench VPS |
| AC-pv-10 | CAP-pv-run-engine | Com batidas faltando, as políticas "pular", "recuperar uma vez" e "rodar todas" produzem exatamente o comportamento de BR-pv-01, BR-pv-02 e BR-pv-03 | teste focado por política |
| AC-pv-11 | CAP-pv-run-engine | Com a execução anterior ainda rodando, a política "pular" registra a nova como pulada e "enfileirar" a roda logo após a anterior | teste focado por política |
| AC-pv-12 | CAP-pv-run-engine | Uma execução que falha é retentada em 1 min, 5 min e 30 min até 3 tentativas; a última falha fica como "falhou" | teste focado com relógio controlado |
| AC-pv-13 | CAP-pv-run-engine | Uma execução que passa do tempo limite da agenda (padrão de 60 s, máximo de 15 min) é interrompida e registrada como "estourou o tempo" | teste focado |
| AC-pv-14 | CAP-pv-run-engine | Nenhuma agenda dispara mais de uma vez no mesmo minuto, mesmo com duas batidas chegando juntas (RULE-pv-11) | teste focado de concorrência |
| AC-pv-19 | CAP-pv-runs-screen | A tela Execuções abre com a pauta do relógio dos últimos 60 minutos (um risco por batida, um vão por batida perdida, uma nota por execução colorida pelo estado), os totais da última hora e uma linha que explica a pauta; tocar numa nota abre o detalhe daquela execução | smoke de browser no painel real |
| AC-pv-20 | CAP-pv-runs-screen | Abaixo da pauta aparecem quatro blocos, com "Precisa de você" dominante: Marca-passo, Agendas dos apps e Filas, cada um levando à tela que resume | smoke de browser no painel real |
| AC-pv-22 | CAP-pv-runs-screen | A lista filtra por estado, origem (agenda de app ou tarefa do sistema), app e texto da agenda, rota ou saída; mostra "Mostrando N de M", carrega mais 20 de cada vez e, quando execuções novas chegam, mostra o aviso "N execuções novas · mostrar" sem redesenhar a lista sob o cursor | smoke de browser no painel real |
| AC-pv-23 | CAP-pv-runs-screen | O detalhe da execução mostra origem, app, alvo, início no fuso de exibição e em UTC (RULE-pv-03), duração, tentativa, políticas e a saída; permite "Retentar agora" em falha, "Cancelar execução" com confirmação quando rodando ou na fila, e "Copiar saída"; a saída é guardada até um limite fixo por execução e, quando cortada, o detalhe avisa que o trecho final foi mantido | smoke de browser no painel real + teste focado do corte |
| AC-pv-24 | CAP-pv-manifest-declarations | Um manifest com `manifest_schema_version` "2.1" e os campos opcionais `schedules`, `queues` e `workers` é aceito; um manifest "2.0" sem eles continua instalando e funcionando como hoje; um worker declarado em `runtime.worker` por manifests 2.0 continua reconhecido (RULE-pv-09) | testes do esquema compartilhado + teste de instalação |
| AC-pv-25 | CAP-pv-manifest-declarations | Uma declaração inválida (rota sem barra inicial, expressão de agenda inválida, nome repetido, consumidor inexistente) recusa a instalação com a mensagem que nomeia o campo; numa atualização, a recusa mantém a versão anterior rodando | testes do esquema + teste de atualização |
| AC-pv-26 | CAP-pv-manifest-declarations | A atualização aplica o que mudou na declaração (agenda nova aparece, removida some, alterada muda) e a desinstalação apaga agendas, filas e workers do app, mantendo as execuções dele no histórico com o app desvinculado (RULE-pv-06) | teste de atualização e de desinstalação |
| AC-pv-42 | CAP-pv-runs-screen | Execuções, Marca-passo e as abas do app mostram estados de carregando, vazio, erro de leitura com "Tentar de novo" e sem resultado de filtro, cada um com texto que explica o que fazer | smoke de browser no painel real |
| AC-pv-43 | CAP-pv-runs-screen | A 360 px de largura, as telas se recompõem (navegação em faixa, linhas empilhadas, gavetas em tela cheia) sem rolagem horizontal, e todo alvo de toque mede ao menos 44 px | smoke visual com inspeção em viewport de 360 px |
| AC-pv-44 | CAP-pv-runs-screen | Com movimento reduzido no sistema, a pauta e os indicadores param num quadro visível e legível; o anel de foco aparece em todo controle focável; modais e gavetas prendem o foco e fecham com Esc | medição visual + teste de acessibilidade |
| AC-pv-49 | CAP-pv-runs-screen | Com 90 dias de histórico de uma agenda de um minuto (cerca de 130 mil execuções), a primeira página da lista e cada mudança de filtro aparecem em até 2 s no bench VPS | medição no bench VPS (smoke de desempenho) |
| AC-pv-45 | CAP-pv-run-engine | Cada ação do dono listada em RULE-pv-12 aparece na auditoria da instalação com autor, objeto e ação; esvaziar uma fila registra também quantos itens foram apagados | teste focado da emissão de auditoria |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-run-engine | 1, 7 | packages/shared/src/background/cron.ts, packages/shared/tests/background/cron.test.ts, packages/shared/package.json, pnpm-lock.yaml, packages/shared/src/index.ts, apps/core/src/background/types.ts, apps/core/src/background/schedule-plan.ts, apps/core/src/background/run-store.ts, apps/core/src/background/engine.ts, apps/core/src/background/output.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0027_background_engine/migration.sql, apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql, apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql, apps/core/tests/migrations/play-vivo-migrations-contract.test.ts, apps/core/src/audit/types.ts, apps/core/src/api/services.ts, apps/core/src/api/server-boot.ts, apps/core/tests/background/schedule-plan.test.ts, apps/core/tests/background/engine.test.ts, apps/core/tests/background/output.test.ts, apps/core/tests/e2e/background-restart.test.ts, apps/core/tests/api/background-router.test.ts, apps/core/src/audit/logger.ts, apps/core/scripts/harness-migrate-fresh.mjs, .aioson/plans/play-vivo/harness-contract.json, apps/core/scripts/harness-smoke-play-vivo.mjs | node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine` + `pnpm --filter @aioson-play-online/core run prisma:gen-postgres` + `pnpm --filter @aioson-play-online/shared test` (cron) + `pnpm --filter @aioson-play-online/core test` (schedule-plan, engine, output, migrations-contract, background-router citando AC-pv-08, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-14, AC-pv-45) + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` (AC-pv-09, AC-pv-14) + `aioson harness:check . --slug=play-vivo` na Fase 7 |
| CAP-pv-runs-screen | 2, 7 | apps/core/src/background/run-queries.ts, apps/core/src/api/routers/background-runs.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/tests/background/run-queries.test.ts, apps/core/tests/api/background-runs-router.test.ts, apps/panel/app/(panel)/runs/page.tsx, apps/panel/components/features/background/RunsSummaryBlocks.tsx, apps/panel/components/features/background/RunsList.tsx, apps/panel/components/features/background/RunFilters.tsx, apps/panel/components/features/background/RunDetailDrawer.tsx, apps/panel/components/ui/drawer.tsx, apps/panel/components/features/background/BackgroundStates.tsx, apps/panel/lib/background-actions.ts, apps/panel/lib/background-view.ts, apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/components/features/ShellLayout.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/tests/lib/nav-active-state.test.ts, apps/panel/app/globals.css, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/background-runs-screen.test.ts, apps/panel/tests/lib/run-detail-drawer.test.ts, apps/panel/tests/lib/shell-responsive-nav.test.ts, .aioson/qa/walkthroughs/play-vivo/runs-screen.json, apps/core/scripts/seed-background-runs.mjs | pnpm --filter @aioson-play-online/core test` (run-queries, background-runs-router citando AC-pv-23) + `pnpm --filter @aioson-play-online/panel test` (background-runs-screen, run-detail-drawer, shell-responsive-nav citando AC-pv-19, AC-pv-20, AC-pv-22, AC-pv-23, AC-pv-42, AC-pv-43, AC-pv-44) + roteiro `runs-screen.json` no `vps` em desktop e 360 px + `node apps/core/scripts/seed-background-runs.mjs` e medição até 2 s (AC-pv-49, Fase 7) |
| CAP-pv-manifest-declarations | 3, 4, 5 | packages/shared/src/manifest/background-declarations.ts, packages/shared/tests/manifest/background-declarations.test.ts, packages/shared/src/manifest/schema-v2.ts, packages/shared/src/manifest/validator.ts, packages/shared/src/manifest/types.ts, packages/shared/src/manifest/index.ts, packages/shared/tests/manifest/validator.test.ts, apps/core/src/lifecycle/manifest.ts, apps/core/tests/lifecycle/manifest.test.ts, apps/core/src/background/declarations.ts, apps/core/tests/background/declarations.test.ts, apps/core/src/lifecycle/install.ts, apps/core/src/lifecycle/update.ts, apps/core/src/lifecycle/uninstall.ts, apps/core/tests/lifecycle/uninstall.test.ts, apps/core/src/api/routers/apps.ts, apps/core/tests/lifecycle/install-background.test.ts, apps/core/tests/lifecycle/update-background.test.ts, docker/dev-vps/marketplace/apps/bg-probe/manifest.json, docker/dev-vps/marketplace/apps/bg-probe/package.json, docker/dev-vps/marketplace/apps/bg-probe/package-lock.json, docker/dev-vps/marketplace/apps/bg-probe/server.mjs, docker/dev-vps/marketplace/apps/bg-probe@0.2.0/manifest.json, docker/dev-vps/marketplace/apps/bg-probe@0.1.1/manifest.json, docker/dev-vps/marketplace/staged-versions.mjs, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md | pnpm --filter @aioson-play-online/shared test` (background-declarations, validator citando AC-pv-24, AC-pv-25) + `pnpm --filter @aioson-play-online/core test` (manifest, declarations, install-background, update-background, uninstall citando AC-pv-24, AC-pv-25, AC-pv-26) + teste do aioson.com (`pnpm vitest run tests/vps-catalog-provider-ingest.test.ts` no repositório `aioson-com`) + no `vps`: `bg-probe@0.1.1` recusado com a versão anterior rodando, `bg-probe@0.2.0` aplicando a diferença, desinstalação com histórico mantido |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pv-run-engine | create | packages/shared/src/background/cron.ts | parseSchedule({ cron, every, timezone })`, `nextOccurrences`, `occurrencesBetween`, `minIntervalMinutes`, `isValidTimeZone` sobre `croner |
| CAP-pv-run-engine | create | packages/shared/tests/background/cron.test.ts | every` para cron, fusos, ocorrências entre dois minutos, intervalo mínimo, expressão inválida |
| CAP-pv-run-engine | modify | packages/shared/package.json | croner` 10.0.1 |
| CAP-pv-run-engine | modify | pnpm-lock.yaml | Atualizado pelo `pnpm install |
| CAP-pv-run-engine | modify | packages/shared/src/index.ts | Reexporta `background/cron |
| CAP-pv-run-engine | create | apps/core/src/background/types.ts | Estados, políticas, origens, gatilhos, backoff `[60_000, 300_000, 1_800_000]`, tempo limite 60 e 900 s, corte de 32 KiB |
| CAP-pv-run-engine | create | apps/core/src/background/schedule-plan.ts | Plano puro de um `tick`: ocorrências vencidas, perdidas por política, sobreposição |
| CAP-pv-run-engine | create | apps/core/src/background/run-store.ts | materialize` com `createMany` e `dedup_key`, `claimQueued` com guarda, `finish`, `scheduleRetry`, `cancel`, `recoverInterrupted |
| CAP-pv-run-engine | create | apps/core/src/background/engine.ts | BackgroundEngine`: trava de `tick`, materialização, liberação de retentativas, despacho, executores por origem, `AbortController`, `runNow`, `retry`, `cancel |
| CAP-pv-run-engine | create | apps/core/src/background/output.ts | Corte do trecho final em 32 KiB seguro para UTF-8 e anexação por tentativa |
| CAP-pv-run-engine | modify | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | BackgroundSchedule` (`background_schedules`), `BackgroundRun` (`background_runs`), `HeartbeatBeat` (`heartbeat_beats`), `AuditAction.background_owner_action`; Postgres regenerado |
| CAP-pv-run-engine | create | apps/core/prisma/migrations/0027_background_engine/migration.sql, apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql, apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql | Três tabelas, índices, chaves estrangeiras e o valor de auditoria nos dois dialetos, reverso no cabeçalho, gêmeo MySQL idêntico |
| CAP-pv-run-engine | create | apps/core/tests/migrations/play-vivo-migrations-contract.test.ts | Migrations `0027` a `0030` nos três conjuntos, gêmeo idêntico, só aditivas, valores de enum preservados |
| CAP-pv-run-engine | modify | apps/core/src/audit/types.ts | background_owner_action |
| CAP-pv-run-engine | modify | apps/core/src/api/services.ts | BackgroundEngine`, `run-store` e executores registrados |
| CAP-pv-run-engine | modify | apps/core/src/api/server-boot.ts | Sem `start()` dos laços; `recoverInterrupted` e marcador `boot` antes de escutar; espera as execuções em curso no desligamento |
| CAP-pv-run-engine | create | apps/core/tests/background/schedule-plan.test.ts | As três políticas de execução perdida e as duas de sobreposição (AC-pv-10, AC-pv-11) |
| CAP-pv-run-engine | create | apps/core/tests/background/engine.test.ts | Uma execução por minuto (AC-pv-08), ticks concorrentes (AC-pv-14), retentativa em 1, 5 e 30 min (AC-pv-12), tempo limite (AC-pv-13), interrupção (AC-pv-09) |
| CAP-pv-run-engine | create | apps/core/tests/background/output.test.ts | Corte em 32 KiB mantém o fim, não parte caractere, marca truncado (AC-pv-23) |
| CAP-pv-run-engine | create | apps/core/tests/e2e/background-restart.test.ts | MariaDB real: motor reinicia com execução rodando, perdidas pela política, duas batidas simultâneas sem duplicata (AC-pv-09, AC-pv-14) |
| CAP-pv-run-engine | create | apps/core/tests/api/background-router.test.ts | Auditoria `background_owner_action` com autor, objeto e ação nas ações de tarefa do sistema (AC-pv-45) |
| CAP-pv-run-engine | reuse | apps/core/src/audit/logger.ts | Sem mudança |
| CAP-pv-run-engine | reuse | apps/core/scripts/harness-migrate-fresh.mjs | Chamado com `--expect=0030_background_queues |
| CAP-pv-run-engine | create | .aioson/plans/play-vivo/harness-contract.json | Semente por `aioson harness:init . --slug=play-vivo`; `RG-build`, `RG-migrate`, `RG-boot`, `RG-smoke` (Fase 7) |
| CAP-pv-run-engine | create | apps/core/scripts/harness-smoke-play-vivo.mjs | Prepara a bancada (publica versões do `bg-probe`, zera o estado) e roda os roteiros da feature pelo CDP |
| CAP-pv-runs-screen | create | apps/core/src/background/run-queries.ts | listRuns` com filtros de estado, origem, app e texto (agenda, rota, erro e saída), `total`, cursor de `id`, 20 por página; `countNewer`; `getRun |
| CAP-pv-runs-screen | create | apps/core/src/api/routers/background-runs.ts | list`, `countNewer`, `get`, `retry`, `cancel`, `summary` com auditoria |
| CAP-pv-runs-screen | modify | apps/core/src/api/routers/_root.ts | backgroundRuns: backgroundRunsRouter |
| CAP-pv-runs-screen | modify | apps/core/src/api/services.ts | runQueries` e `attention` no grafo |
| CAP-pv-runs-screen | create | apps/core/tests/background/run-queries.test.ts | Cada filtro, texto acima de 200 recusado, total, cursor, mais novas |
| CAP-pv-runs-screen | create | apps/core/tests/api/background-runs-router.test.ts | Retentar em falha, cancelar rodando e na fila, auditoria (AC-pv-23, AC-pv-45), sem autenticação recusado |
| CAP-pv-runs-screen | create | apps/panel/app/(panel)/runs/page.tsx | Pauta, linha explicativa, quatro blocos, lista e detalhe; estados de carregando, vazio, erro com "Tentar de novo" e sem resultado |
| CAP-pv-runs-screen | create | apps/panel/components/features/background/RunsSummaryBlocks.tsx | "Precisa de você" dominante e Marca-passo, Agendas dos apps e Filas, cada um levando à tela que resume |
| CAP-pv-runs-screen | create | apps/panel/components/features/background/RunsList.tsx | Linhas por id, faixa lateral de 2 px na falha, "Mostrando N de M", "Carregar mais 20", aviso "N execuções novas · mostrar" sem redesenhar a lista |
| CAP-pv-runs-screen | create | apps/panel/components/features/background/RunFilters.tsx | Estado, origem, app e texto com `maxLength` 200 |
| CAP-pv-runs-screen | create | apps/panel/components/features/background/RunDetailDrawer.tsx | Origem, app, alvo, início no fuso e em UTC, duração, tentativa, políticas, saída; "Retentar agora", "Cancelar execução" com confirmação, "Copiar saída", aviso de corte |
| CAP-pv-runs-screen | create | apps/panel/components/ui/drawer.tsx | Gaveta lateral sobre `<dialog>` com `showModal`, foco preso, `Esc`, tela cheia abaixo de 900 px |
| CAP-pv-runs-screen | create | apps/panel/components/features/background/BackgroundStates.tsx | Carregando, vazio, erro com "Tentar de novo" e sem resultado de filtro, com texto que diz o que fazer |
| CAP-pv-runs-screen | create | apps/panel/lib/background-actions.ts | listRunsAction`, `countNewerRunsAction`, `getRunAction`, `retryRunAction`, `cancelRunAction`, `getSummaryAction |
| CAP-pv-runs-screen | create | apps/panel/lib/background-view.ts | Mapeamento estado → tom, texto de "Mostrando", fusão das novas na lista |
| CAP-pv-runs-screen | modify | apps/panel/lib/nav-items.ts | "Execuções" (`/runs`) no grupo |
| CAP-pv-runs-screen | modify | apps/panel/components/features/Sidebar.tsx | Faixa horizontal com quebra abaixo de 900 px, alvos de 44 px |
| CAP-pv-runs-screen | modify | apps/panel/components/features/ShellLayout.tsx | Coluna abaixo de 900 px, padding de 16 px |
| CAP-pv-runs-screen | modify | apps/panel/tests/lib/two-channel-curation.test.ts | Contagem e chaves com "Execuções" |
| CAP-pv-runs-screen | modify | apps/panel/tests/lib/nav-active-state.test.ts | /runs` e `/heartbeat` marcados |
| CAP-pv-runs-screen | modify | apps/panel/app/globals.css | Classes da pauta, da faixa de falha e da gaveta só com slots existentes; quadro parado sob movimento reduzido |
| CAP-pv-runs-screen | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | background.runs.*`, `background.states.* |
| CAP-pv-runs-screen | create | apps/panel/tests/lib/background-runs-screen.test.ts | Pauta e linha explicativa, quatro blocos, filtros, "Mostrando N de M", aviso de novas, estados (AC-pv-19, AC-pv-20, AC-pv-22, AC-pv-42) |
| CAP-pv-runs-screen | create | apps/panel/tests/lib/run-detail-drawer.test.ts | Fuso e UTC, retentar só em falha, cancelar com confirmação, copiar, aviso de corte, `<dialog>` (AC-pv-23, AC-pv-44) |
| CAP-pv-runs-screen | create | apps/panel/tests/lib/shell-responsive-nav.test.ts | Classes da faixa abaixo de 900 px e alvos de 44 px (AC-pv-43) |
| CAP-pv-runs-screen | create | .aioson/qa/walkthroughs/play-vivo/runs-screen.json | Pauta, nota abre detalhe, filtros, carregar mais, retentar, cancelar, estados e 360 px |
| CAP-pv-runs-screen | create | apps/core/scripts/seed-background-runs.mjs | Semeia 130 mil execuções de uma agenda de um minuto em 90 dias no banco da bancada e mede primeira página e filtros (AC-pv-49) |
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

## Phase 7 — Integração pelo caminho de produção, desempenho, harness e regressão

- CAP/AC: CAP-pv-run-engine (harness e smoke), CAP-pv-runs-screen (AC-pv-49), CAP-pv-manifest-declarations (doc do ecossistema); todas as CAPs pelo caminho real; métricas de sucesso do PRD que a bancada mede.
- User-visible outcome: com 130 mil execuções semeadas, a primeira página de Execuções e cada mudança de filtro aparecem em até 2 s no `vps`; os roteiros da feature passam em sequência no stack real; o canário do segredo não aparece em logs, auditoria, respostas nem lista de processos; o mapa do ecossistema marca worker e agendador como entregues.
- Implementation: (1) `seed-background-runs.mjs` e medição; (2) DEV autora `.aioson/plans/play-vivo/harness-contract.json` (semente `aioson harness:init . --slug=play-vivo`) com `RG-build` (`pnpm typecheck && pnpm build`), `RG-migrate` (`node apps/core/scripts/harness-migrate-fresh.mjs --expect=0030_background_queues`), `RG-boot` (`node apps/core/scripts/harness-boot-probe.mjs`) e `RG-smoke` (`node apps/core/scripts/harness-smoke-play-vivo.mjs`); (3) `harness-smoke-play-vivo.mjs` prepara a bancada e roda os roteiros do VPS; (4) busca dos canários; (5) `ecossistema-play-online.md`; (6) regressão completa; (7) medição de "começa em até 60 s" e "falha chega ao dono em até uma batida" com o `bg-probe` por 24 h, e reinício do core durante uma execução sem execução sem registro.
- Create/modify/reuse/retire: `.aioson/plans/play-vivo/harness-contract.json`, `apps/core/scripts/harness-smoke-play-vivo.mjs`, `apps/core/scripts/seed-background-runs.mjs`, `.aioson/docs/integrations/ecossistema-play-online.md`.
- Verification: `pnpm typecheck && pnpm build && pnpm test` + `aioson harness:check . --slug=play-vivo` + `aioson ac:test-audit . --feature=play-vivo --strict` + os roteiros verdes + medição de AC-pv-49 registrada + `aioson verify:artifact . --kind=visual --slug=play-vivo --url=https://play.127-0-0-1.sslip.io/runs --runtime` (consultivo).
- Done when: os `RG-*` passam no stack real; AC-pv-49 medido em até 2 s; as métricas de sucesso possíveis sem o atendimento registradas; nenhum canário encontrado.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/scripts/seed-background-runs.mjs,.aioson/plans/play-vivo/harness-contract.json,apps/core/scripts/harness-smoke-play-vivo.mjs,.aioson/docs/integrations/ecossistema-play-online.md --task="unit phase-7-backend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
