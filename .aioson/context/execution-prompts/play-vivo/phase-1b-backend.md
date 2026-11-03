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

# Unit contract — play-vivo / phase-1b-backend

- Feature: play-vivo
- Lane: backend (write paths: apps/core/**, packages/shared/**, apps/hosting/**, scripts/**, docker/**, docs/installation.md, .github/workflows/ci.yml, pnpm-lock.yaml, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md, .aioson/plans/play-vivo/harness-contract.json, apps/panel/app/api/heartbeat/route.ts, apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/tests/lib/heartbeat-route.test.ts)
- Phase: 1b-backend — wave 2 of 21
- Scope: CAP-pv-run-engine (AC-pv-08, AC-pv-09, AC-pv-12, AC-pv-13, AC-pv-14)
- Capabilities: CAP-pv-run-engine
- Acceptance criteria: AC-pv-08, AC-pv-09, AC-pv-12, AC-pv-13, AC-pv-14
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-10, AC-pv-11, AC-pv-45
- Allowed files (create/modify ONLY these):
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0027_background_engine/migration.sql
  - apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql
  - apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql
  - apps/core/tests/migrations/play-vivo-migrations-contract.test.ts
  - apps/core/src/audit/types.ts
  - apps/core/src/background/run-store.ts
  - apps/core/src/background/engine.ts
  - apps/core/tests/background/engine.test.ts
- Done when: `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test` verdes
- Verification:
  - `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test` verdes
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
| AC-pv-45 | CAP-pv-run-engine | Cada ação do dono listada em RULE-pv-12 aparece na auditoria da instalação com autor, objeto e ação; esvaziar uma fila registra também quantos itens foram apagados | teste focado da emissão de auditoria |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-run-engine | 1, 7 | packages/shared/src/background/cron.ts, packages/shared/tests/background/cron.test.ts, packages/shared/package.json, pnpm-lock.yaml, packages/shared/src/index.ts, apps/core/src/background/types.ts, apps/core/src/background/schedule-plan.ts, apps/core/src/background/run-store.ts, apps/core/src/background/engine.ts, apps/core/src/background/output.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0027_background_engine/migration.sql, apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql, apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql, apps/core/tests/migrations/play-vivo-migrations-contract.test.ts, apps/core/src/audit/types.ts, apps/core/src/api/services.ts, apps/core/src/api/server-boot.ts, apps/core/tests/background/schedule-plan.test.ts, apps/core/tests/background/engine.test.ts, apps/core/tests/background/output.test.ts, apps/core/tests/e2e/background-restart.test.ts, apps/core/tests/api/background-router.test.ts, apps/core/src/audit/logger.ts, apps/core/scripts/harness-migrate-fresh.mjs, .aioson/plans/play-vivo/harness-contract.json, apps/core/scripts/harness-smoke-play-vivo.mjs | node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine` + `pnpm --filter @aioson-play-online/core run prisma:gen-postgres` + `pnpm --filter @aioson-play-online/shared test` (cron) + `pnpm --filter @aioson-play-online/core test` (schedule-plan, engine, output, migrations-contract, background-router citando AC-pv-08, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-14, AC-pv-45) + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` (AC-pv-09, AC-pv-14) + `aioson harness:check . --slug=play-vivo` na Fase 7 |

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

## Plan section for this phase (from the plan)

## Phase 1 — O marca-passo bate a cada minuto e as tarefas do Play rodam sozinhas, visíveis na tela Marca-passo

- CAP/AC: CAP-pv-heartbeat (AC-pv-01, AC-pv-02, AC-pv-03, AC-pv-04, AC-pv-05, AC-pv-48), CAP-pv-run-engine (AC-pv-08, AC-pv-09, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-14, AC-pv-45 nas tarefas), CAP-pv-system-tasks (AC-pv-15, AC-pv-16, AC-pv-17, AC-pv-18); RULE-pv-01, RULE-pv-03, RULE-pv-05, RULE-pv-06, RULE-pv-11, RULE-pv-12; BR-pv-01 a BR-pv-09.
- User-visible outcome: no `vps` reconstruído, o instalador termina com o timer ligado; "Trabalho de fundo › Marca-passo" mostra a pauta dos últimos 60 minutos, "Batendo" e a hora da última batida avançando a cada minuto. Parar o timer leva a "Atrasado" e "Parado há N min" com as execuções esperando e o comando de reparo com copiar; rodar o comando volta a bater e mostra recuperadas e puladas. "Testar batida agora" mostra hora e tempo de resposta. As cinco tarefas do sistema aparecem com pausar, retomar e rodar agora por modal; um domínio forçado a só-HTTP recebe as tentativas de certificado sozinho, cada uma como execução. Re-rodar o instalador não duplica a entrada; o desinstalador a remove.
- Implementation: (1) `croner` e `cron.ts` no `packages/shared`; (2) `0027_background_engine` nos três conjuntos, Postgres regenerado, `background_owner_action`; (3) `types`, `schedule-plan`, `run-store`, `output`, `engine`; (4) `heartbeat.ts`, `staff.ts`, `system-tasks.ts`, `runs-retention.ts`, `releaseStale`; (5) boot sem os laços, com `recoverInterrupted`, marcador `boot` e `ensureSystemSchedules`; (6) router `background` e registro; (7) CLI `heartbeat`, unidades, `install.sh` (`install_heartbeat_timer` e `--repair-heartbeat`), `uninstall.sh`, CI, `simulate.sh`, docs; (8) painel: grupo de navegação, página Marca-passo, componentes, ações, formato, i18n; (9) roteiro `heartbeat.json`.
- Create/modify/reuse/retire: linhas de CAP-pv-heartbeat, CAP-pv-run-engine (exceto `harness-contract.json` e `harness-smoke-play-vivo.mjs`, da Fase 7) e CAP-pv-system-tasks.
- Verification: `pnpm install --frozen-lockfile && node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/shared test && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck` + `E2E_DB=1 DATABASE_URL=$E2E_DATABASE_URL pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` + bancada reconstruída (`docker compose -f docker/dev-vps/docker-compose.yml up -d --build`, `vps-provision`): `MSYS_NO_PATHCONV=1 docker exec aioson-vps systemctl list-timers aioson-play-online-heartbeat.timer` com uma linha antes e depois de re-rodar `vps-provision`; `systemctl stop` do timer, espera de 6 min e roteiro `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/heartbeat.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222`; reinício do core com uma execução lenta rodando; `uninstall.sh` seguido de `systemctl list-timers` vazio.
- Done when: AC-pv-01 a AC-pv-05, AC-pv-08 a AC-pv-18, AC-pv-45 nas tarefas e AC-pv-48 observáveis; suítes verdes.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/prisma/schema.prisma,apps/core/prisma/schema.postgresql.prisma,apps/core/prisma/migrations/0027_background_engine/migration.sql,apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql,apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql,apps/core/tests/migrations/play-vivo-migrations-contract.test.ts,apps/core/src/audit/types.ts,apps/core/src/background/run-store.ts,apps/core/src/background/engine.ts,apps/core/tests/background/engine.test.ts --task="unit phase-1b-backend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
