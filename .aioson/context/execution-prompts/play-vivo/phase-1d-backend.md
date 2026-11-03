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

# Unit contract — play-vivo / phase-1d-backend

- Feature: play-vivo
- Lane: backend (write paths: apps/core/**, packages/shared/**, apps/hosting/**, scripts/**, docker/**, docs/installation.md, .github/workflows/ci.yml, pnpm-lock.yaml, .aioson/docs/integrations/play-online-vps-catalog.md, .aioson/docs/integrations/ecossistema-play-online.md, .aioson/plans/play-vivo/harness-contract.json, apps/panel/app/api/heartbeat/route.ts, apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/tests/lib/heartbeat-route.test.ts)
- Phase: 1d-backend — wave 4 of 21
- Scope: CAP-pv-heartbeat, CAP-pv-run-engine, CAP-pv-system-tasks (AC-pv-05, AC-pv-09, AC-pv-14, AC-pv-17, AC-pv-45)
- Capabilities: CAP-pv-heartbeat, CAP-pv-run-engine, CAP-pv-system-tasks
- Acceptance criteria: AC-pv-05, AC-pv-09, AC-pv-14, AC-pv-17, AC-pv-45
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-01, AC-pv-02, AC-pv-03, AC-pv-04, AC-pv-08, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-15, AC-pv-16, AC-pv-18, AC-pv-48
- Allowed files (create/modify ONLY these):
  - apps/core/src/api/routers/background.ts
  - apps/core/tests/api/background-router.test.ts
  - apps/core/src/api/routers/_root.ts
  - apps/core/src/api/services.ts
  - apps/core/src/api/server-boot.ts
  - apps/core/src/cli/commands/heartbeat.ts
  - apps/core/tests/cli/heartbeat-command.test.ts
  - apps/core/tests/e2e/background-restart.test.ts
- Done when: `pnpm --filter @aioson-play-online/core test` verde e `E2E_DB=1 DATABASE_URL=$E2E_DATABASE_URL pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` verde
- Verification:
  - `pnpm --filter @aioson-play-online/core test` verde e `E2E_DB=1 DATABASE_URL=$E2E_DATABASE_URL pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` verde
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-01 | CAP-pv-heartbeat | Numa VPS recém-instalada, a entrada do agendador do sistema existe e chama o Play a cada minuto; a tela Marca-passo mostra "Batendo" com a hora da última batida e essa hora avança a cada minuto; se o agendador do sistema não puder ser configurado, o instalador para com a mensagem e o comando de reparo | teste focado do instalador + smoke no bench VPS |
| AC-pv-02 | CAP-pv-heartbeat | Re-rodar o instalador numa VPS que já tinha o Play sem marca-passo instala a entrada, e re-rodar de novo não a duplica | teste focado do instalador (idempotência) + smoke no bench VPS |
| AC-pv-03 | CAP-pv-heartbeat | Com a entrada removida, a tela passa a "Atrasado" depois de 2 minutos sem batida e a "Parado há N min" depois de 5, mostrando quantas execuções esperam e o comando de reparo com botão de copiar | teste focado dos limiares + smoke de browser no painel real |
| AC-pv-04 | CAP-pv-heartbeat | Rodar o comando de reparo reinstala a entrada; quando a batida volta, a tela mostra quantas execuções atrasadas foram recuperadas e quantas puladas | teste focado + smoke de browser no painel real |
| AC-pv-05 | CAP-pv-heartbeat | "Testar batida agora" registra uma batida imediata e mostra a hora e o tempo de resposta do core; batidas perdidas nas últimas 24 h aparecem listadas com o horário e o motivo conhecido | teste focado + smoke de browser no painel real |
| AC-pv-08 | CAP-pv-run-engine | Toda agenda vencida gera exatamente uma execução por minuto, com estado, início, duração, tentativa e saída registrados no banco | teste focado do motor (deduplicação por minuto) |
| AC-pv-09 | CAP-pv-run-engine | Reiniciar o core com uma execução rodando não perde nada: ela aparece como falha por interrupção e é retentada pela política; as agendas que venceram durante a parada seguem a política de execução perdida (RULE-pv-01) | teste de integração com reinício + smoke no bench VPS |
| AC-pv-10 | CAP-pv-run-engine | Com batidas faltando, as políticas "pular", "recuperar uma vez" e "rodar todas" produzem exatamente o comportamento de BR-pv-01, BR-pv-02 e BR-pv-03 | teste focado por política |
| AC-pv-11 | CAP-pv-run-engine | Com a execução anterior ainda rodando, a política "pular" registra a nova como pulada e "enfileirar" a roda logo após a anterior | teste focado por política |
| AC-pv-12 | CAP-pv-run-engine | Uma execução que falha é retentada em 1 min, 5 min e 30 min até 3 tentativas; a última falha fica como "falhou" | teste focado com relógio controlado |
| AC-pv-13 | CAP-pv-run-engine | Uma execução que passa do tempo limite da agenda (padrão de 60 s, máximo de 15 min) é interrompida e registrada como "estourou o tempo" | teste focado |
| AC-pv-14 | CAP-pv-run-engine | Nenhuma agenda dispara mais de uma vez no mesmo minuto, mesmo com duas batidas chegando juntas (RULE-pv-11) | teste focado de concorrência |
| AC-pv-15 | CAP-pv-system-tasks | Um domínio que caiu em só-HTTP recebe as tentativas de certificado nos tempos da política existente (1 min, 5 min, 30 min, 1 h, 6 h, 24 h) sem clique do dono, e cada tentativa aparece como execução da tarefa "Retentativa de certificado"; os certificados que já tinham tentativa marcada antes da atualização do Play seguem no horário marcado, sem recomeçar a contagem | teste focado + smoke no bench VPS |
| AC-pv-16 | CAP-pv-system-tasks | O vigia de vencimento, a retenção da auditoria e a revogação de credencial de IA rodam pelo motor nos horários de hoje e aparecem como tarefas do sistema com o histórico de execuções; as revogações de credencial de IA pendentes antes da atualização continuam sendo tentadas no mesmo prazo de 24 h | teste focado por tarefa |
| AC-pv-17 | CAP-pv-system-tasks | Pausar e retomar uma tarefa do sistema pede confirmação; pausada, ela não gera execuções; "Rodar agora" gera uma execução imediata; nenhuma tarefa do sistema pode ser criada ou excluída pelo painel | smoke de browser no painel real |
| AC-pv-18 | CAP-pv-system-tasks | A retenção apaga execuções com mais de 90 dias e mantém as mais novas (RULE-pv-06) | teste focado da retenção |
| AC-pv-48 | CAP-pv-heartbeat | O desinstalador do painel remove a entrada do agendador do sistema; depois dele, nenhuma chamada ao Play sai do agendador | teste focado do desinstalador |
| AC-pv-45 | CAP-pv-run-engine | Cada ação do dono listada em RULE-pv-12 aparece na auditoria da instalação com autor, objeto e ação; esvaziar uma fila registra também quantos itens foram apagados | teste focado da emissão de auditoria |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-heartbeat | 1 | scripts/systemd/aioson-play-online-heartbeat.timer, scripts/systemd/aioson-play-online-heartbeat.service, scripts/install.sh, scripts/uninstall.sh, scripts/systemd/README.md, docs/installation.md, .github/workflows/ci.yml, docker/dev-vps/simulate.sh, docker/dev-vps/README.md, apps/core/src/cli/commands/heartbeat.ts, apps/core/src/background/heartbeat.ts, apps/core/src/background/staff.ts, apps/core/src/api/routers/background.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/tests/background/heartbeat-units.test.ts, apps/core/tests/background/heartbeat.test.ts, apps/core/tests/cli/heartbeat-command.test.ts, apps/core/tests/background/staff.test.ts, apps/core/tests/api/background-router.test.ts, apps/panel/app/(panel)/heartbeat/page.tsx, apps/panel/components/features/background/HeartbeatStatus.tsx, apps/panel/components/features/background/MissedBeatsList.tsx, apps/panel/components/features/background/ClockStaff.tsx, apps/panel/components/features/background/useBackgroundPoll.ts, apps/panel/lib/background-actions.ts, apps/panel/lib/background-format.ts, apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/background-heartbeat.test.ts, apps/panel/tests/lib/clock-staff.test.ts, apps/panel/tests/lib/background-actions.test.ts, apps/panel/tests/lib/background-format.test.ts, .aioson/qa/walkthroughs/play-vivo/heartbeat.json | pnpm --filter @aioson-play-online/core test` (heartbeat-units, heartbeat, heartbeat-command, staff, background-router citando AC-pv-01, AC-pv-02, AC-pv-03, AC-pv-04, AC-pv-05, AC-pv-48) + `pnpm --filter @aioson-play-online/panel test` (background-heartbeat, clock-staff, background-actions, background-format) + no `vps`: `systemctl list-timers` com uma entrada, re-execução do instalador sem duplicar, roteiro `heartbeat.json`, `uninstall.sh` sem chamada depois |
| CAP-pv-run-engine | 1, 7 | packages/shared/src/background/cron.ts, packages/shared/tests/background/cron.test.ts, packages/shared/package.json, pnpm-lock.yaml, packages/shared/src/index.ts, apps/core/src/background/types.ts, apps/core/src/background/schedule-plan.ts, apps/core/src/background/run-store.ts, apps/core/src/background/engine.ts, apps/core/src/background/output.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0027_background_engine/migration.sql, apps/core/prisma/migrations-mysql/0027_background_engine/migration.sql, apps/core/prisma/migrations-postgresql/0027_background_engine/migration.sql, apps/core/tests/migrations/play-vivo-migrations-contract.test.ts, apps/core/src/audit/types.ts, apps/core/src/api/services.ts, apps/core/src/api/server-boot.ts, apps/core/tests/background/schedule-plan.test.ts, apps/core/tests/background/engine.test.ts, apps/core/tests/background/output.test.ts, apps/core/tests/e2e/background-restart.test.ts, apps/core/tests/api/background-router.test.ts, apps/core/src/audit/logger.ts, apps/core/scripts/harness-migrate-fresh.mjs, .aioson/plans/play-vivo/harness-contract.json, apps/core/scripts/harness-smoke-play-vivo.mjs | node apps/core/scripts/harness-migrate-fresh.mjs --expect=0027_background_engine` + `pnpm --filter @aioson-play-online/core run prisma:gen-postgres` + `pnpm --filter @aioson-play-online/shared test` (cron) + `pnpm --filter @aioson-play-online/core test` (schedule-plan, engine, output, migrations-contract, background-router citando AC-pv-08, AC-pv-10, AC-pv-11, AC-pv-12, AC-pv-13, AC-pv-14, AC-pv-45) + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/background-restart.test.ts` (AC-pv-09, AC-pv-14) + `aioson harness:check . --slug=play-vivo` na Fase 7 |
| CAP-pv-system-tasks | 1 | apps/core/src/background/system-tasks.ts, apps/core/src/background/runs-retention.ts, apps/core/src/cert-jobs/prisma-adapter.ts, apps/core/tests/cert-jobs/prisma-adapter.test.ts, apps/core/src/cert-jobs/scheduler.ts, apps/core/src/cert-jobs/cert-watcher.ts, apps/core/src/audit/retention-cron.ts, apps/core/src/ai-platform/revocation.ts, apps/core/src/api/routers/certs.ts, apps/core/src/api/server-boot.ts, apps/core/src/api/services.ts, apps/core/src/api/routers/background.ts, apps/core/tests/background/system-tasks.test.ts, apps/core/tests/background/runs-retention.test.ts, apps/core/tests/api/background-router.test.ts, apps/panel/components/features/background/SystemTasksList.tsx, apps/panel/components/features/background/BackgroundConfirmDialog.tsx, apps/panel/lib/background-actions.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/background-system-tasks.test.ts | pnpm --filter @aioson-play-online/core test` (system-tasks, runs-retention, prisma-adapter, background-router citando AC-pv-15, AC-pv-16, AC-pv-17, AC-pv-18) + `pnpm --filter @aioson-play-online/panel test` (background-system-tasks citando AC-pv-17) + no `vps`: domínio forçado a só-HTTP recebe as tentativas como execuções de "Retentativa de certificado" sem clique |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pv-heartbeat | create | scripts/systemd/aioson-play-online-heartbeat.timer | OnCalendar=*-*-* *:*:00`, `AccuracySec=1s`, `Persistent=false`, `WantedBy=timers.target |
| CAP-pv-heartbeat | create | scripts/systemd/aioson-play-online-heartbeat.service | Type=oneshot`, `TimeoutStartSec=50s`, `ExecStart=/usr/bin/node /opt/aioson/play-online-src/apps/core/dist/cli/index.js heartbeat --source system |
| CAP-pv-heartbeat | modify | scripts/install.sh | install_heartbeat_timer` (copia, reescreve caminhos e usuário, `daemon-reload`, `enable --now`, confere `is-active` e senão `die` com mensagem e comando de reparo) na sequência principal; flag `--repair-heartbeat` que só roda essa função |
| CAP-pv-heartbeat | modify | scripts/uninstall.sh | Timer e serviço do marca-passo desligados e removidos antes das demais unidades; texto de confirmação os cita |
| CAP-pv-heartbeat | modify | scripts/systemd/README.md | Timer e serviço, passo manual com `*.timer` e o comando de reparo |
| CAP-pv-heartbeat | modify | docs/installation.md | Marca-passo instalado, como conferir e o comando de reparo |
| CAP-pv-heartbeat | modify | .github/workflows/ci.yml | Verifica as duas unidades novas; roda `tests/e2e/background-restart.test.ts` no job de MariaDB como o `caddy-fallback` (179-187) |
| CAP-pv-heartbeat | modify | docker/dev-vps/simulate.sh | Reinstala e liga timer e serviço do marca-passo |
| CAP-pv-heartbeat | modify | docker/dev-vps/README.md | Timer na bancada, como ver as batidas e o roteiro `heartbeat.json |
| CAP-pv-heartbeat | create | apps/core/src/cli/commands/heartbeat.ts | --source system` (padrão) ou `operator`; `loadCliConfig` + `fetch` em `/trpc/background.beat` com `x-internal-auth`; sem resposta grava batida `ok=false` `core_unreachable` por `PrismaClient` avulso e sai 1; `--json |
| CAP-pv-heartbeat | create | apps/core/src/background/heartbeat.ts | recordBeat`, `recordBootMarker`, `heartbeatStatus(now)` com limiares 2 e 5 min, intervalos perdidos com motivo, recuperadas e puladas, modo `vps` ou `hosted`, comando de reparo |
| CAP-pv-heartbeat | create | apps/core/src/background/staff.ts | staffWindow({ minutes: 60, appSlug? })` → minutos com batida, vãos e notas `{ runId, status, minute } |
| CAP-pv-heartbeat | create | apps/core/src/api/routers/background.ts | beat`, `heartbeatStatus`, `staff`, `systemTasks.list`, `systemTasks.pause`, `systemTasks.resume`, `systemTasks.runNow`, todos `protectedProcedure |
| CAP-pv-heartbeat | modify | apps/core/src/api/routers/_root.ts | background: backgroundRouter |
| CAP-pv-heartbeat | modify | apps/core/src/api/services.ts | heartbeat` e `staff` no grafo |
| CAP-pv-heartbeat | create | apps/core/tests/background/heartbeat-units.test.ts | Diretivas das duas unidades; `install.sh` chama `install_heartbeat_timer` na sequência e aceita `--repair-heartbeat`; `uninstall.sh` remove as duas (AC-pv-01, AC-pv-02, AC-pv-48) |
| CAP-pv-heartbeat | create | apps/core/tests/background/heartbeat.test.ts | Batendo, Atrasado aos 2 min e Parado aos 5; motivos; manual não muda estado; recuperadas e puladas; comando com flags só quando diferem (AC-pv-03, AC-pv-04, AC-pv-05) |
| CAP-pv-heartbeat | create | apps/core/tests/cli/heartbeat-command.test.ts | Servidor HTTP falso recebe o cabeçalho e não o argv; core fora grava `core_unreachable` e sai 1 (AC-pv-01, AC-pv-05) |
| CAP-pv-heartbeat | create | apps/core/tests/background/staff.test.ts | 60 minutos com batidas, vãos e notas por estado; filtro por app |
| CAP-pv-heartbeat | create | apps/core/tests/api/background-router.test.ts | beat` e `heartbeatStatus` pelo router real; sem `x-internal-auth` recusado |
| CAP-pv-heartbeat | create | apps/panel/app/(panel)/heartbeat/page.tsx | Marca-passo: pauta, cartão de estado, batidas perdidas, comando de reparo, tarefas do sistema |
| CAP-pv-heartbeat | create | apps/panel/components/features/background/HeartbeatStatus.tsx | Estado com tom do slot, última batida, esperando, recuperadas e puladas, comando com copiar, "Testar batida agora" com hora e tempo de resposta |
| CAP-pv-heartbeat | create | apps/panel/components/features/background/MissedBeatsList.tsx | Intervalos das últimas 24 h com horário e motivo |
| CAP-pv-heartbeat | create | apps/panel/components/features/background/ClockStaff.tsx | SVG de cinco linhas de 1 px a cada 8 px, compasso de 2 px em `--produto`, risco por batida, vão por batida perdida, nota por execução no tom do estado, nota que abre o detalhe, linha que explica a pauta, quadro parado sob movimento reduzido |
| CAP-pv-heartbeat | create | apps/panel/components/features/background/useBackgroundPoll.ts | Gancho de polling de 10 s por server action, pausa com a aba oculta |
| CAP-pv-heartbeat | create | apps/panel/lib/background-actions.ts | getHeartbeatStatusAction`, `testHeartbeatAction`, `getStaffAction`, ações das tarefas do sistema |
| CAP-pv-heartbeat | create | apps/panel/lib/background-format.ts | Horário no fuso (padrão Brasília) e em UTC, duração, "há N min", texto da expressão de agenda |
| CAP-pv-heartbeat | modify | apps/panel/lib/nav-items.ts | Grupo "Trabalho de fundo" com "Marca-passo" (`/heartbeat`) |
| CAP-pv-heartbeat | modify | apps/panel/components/features/Sidebar.tsx | Título de grupo e ícone novo |
| CAP-pv-heartbeat | modify | apps/panel/tests/lib/two-channel-curation.test.ts | Nova contagem e chaves do grupo |
| CAP-pv-heartbeat | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | shell.nav` do grupo e `background.heartbeat.*` nos dois idiomas |
| CAP-pv-heartbeat | create | apps/panel/tests/lib/background-heartbeat.test.ts | Três estados, comando com copiar, teste de batida, motivos (AC-pv-03, AC-pv-04, AC-pv-05) |
| CAP-pv-heartbeat | create | apps/panel/tests/lib/clock-staff.test.ts | Riscos, vãos, notas por estado, rótulos acessíveis, classe de movimento reduzido |
| CAP-pv-heartbeat | create | apps/panel/tests/lib/background-actions.test.ts | Procedimentos e `actorUserId`; sem sessão redireciona e não chama o core |
| CAP-pv-heartbeat | create | apps/panel/tests/lib/background-format.test.ts | Fuso, UTC, duração, relativo, texto de expressões comuns |
| CAP-pv-heartbeat | create | .aioson/qa/walkthroughs/play-vivo/heartbeat.json | Marca-passo Batendo; timer parado → Atrasado e Parado com comando; reparo → recuperadas e puladas; testar batida |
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
| CAP-pv-system-tasks | create | apps/core/src/background/system-tasks.ts | Definições `cert_retry`, `cert_watch`, `audit_retention`, `ai_revocation`, `runs_retention` com expressão UTC, sonda de trabalho e execução; `ensureSystemSchedules` sem desfazer pausa |
| CAP-pv-system-tasks | create | apps/core/src/background/runs-retention.ts | Apaga em lotes execuções acima de 90 dias e batidas acima de 7 |
| CAP-pv-system-tasks | modify | apps/core/src/cert-jobs/prisma-adapter.ts | releaseStale(olderThan)` volta para `pending` sem mexer em `attempts` nem `next_retry_at |
| CAP-pv-system-tasks | modify | apps/core/tests/cert-jobs/prisma-adapter.test.ts | releaseStale |
| CAP-pv-system-tasks | reuse | apps/core/src/cert-jobs/scheduler.ts | Sem mudança; chamado em laço pela tarefa |
| CAP-pv-system-tasks | reuse | apps/core/src/cert-jobs/cert-watcher.ts | Sem mudança |
| CAP-pv-system-tasks | reuse | apps/core/src/audit/retention-cron.ts | Sem mudança; o `start()` deixa de ser chamado |
| CAP-pv-system-tasks | reuse | apps/core/src/ai-platform/revocation.ts | Sem mudança; o `start()` deixa de ser chamado |
| CAP-pv-system-tasks | reuse | apps/core/src/api/routers/certs.ts | Sem mudança |
| CAP-pv-system-tasks | modify | apps/core/src/api/server-boot.ts | ensureSystemSchedules` na subida |
| CAP-pv-system-tasks | modify | apps/core/src/api/services.ts | Registra o executor das tarefas com os serviços existentes; sem Caddy configurado as tarefas de certificado não são criadas |
| CAP-pv-system-tasks | create | apps/core/src/api/routers/background.ts | Pausar, retomar e rodar agora; criar e excluir não existem |
| CAP-pv-system-tasks | create | apps/core/tests/background/system-tasks.test.ts | cert_retry` só com job vencido e mantendo o `next_retry_at` gravado (AC-pv-15), `CertJob` preso liberado, horários das demais e prazo de 24 h das revogações (AC-pv-16), pausada não gera execução (AC-pv-17) |
| CAP-pv-system-tasks | create | apps/core/tests/background/runs-retention.test.ts | 90 dias apagados, mais novas mantidas (AC-pv-18) |
| CAP-pv-system-tasks | create | apps/core/tests/api/background-router.test.ts | Pausar, retomar e rodar agora pelo router real |
| CAP-pv-system-tasks | create | apps/panel/components/features/background/SystemTasksList.tsx | Linhas por id persistido com expressão, próxima, última e estado; pausar, retomar e rodar agora |
| CAP-pv-system-tasks | create | apps/panel/components/features/background/BackgroundConfirmDialog.tsx | Modal que nomeia ação, objeto e consequência, verbo no botão, cancelar, armado contra duplo clique; variante destrutiva |
| CAP-pv-system-tasks | create | apps/panel/lib/background-actions.ts | pauseSystemTaskAction`, `resumeSystemTaskAction`, `runSystemTaskNowAction |
| CAP-pv-system-tasks | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | background.systemTasks.*` e `background.confirm.* |
| CAP-pv-system-tasks | create | apps/panel/tests/lib/background-system-tasks.test.ts | Modal com confirmar e com cancelar, rodar agora, sem criar nem excluir (AC-pv-17) |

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
- Prototype: .aioson/briefings/play-vivo/prototype.html (114 KB) — the visual contract for the UI files of this unit; a unit without UI files never opens it.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/src/api/routers/background.ts,apps/core/tests/api/background-router.test.ts,apps/core/src/api/routers/_root.ts,apps/core/src/api/services.ts,apps/core/src/api/server-boot.ts,apps/core/src/cli/commands/heartbeat.ts,apps/core/tests/cli/heartbeat-command.test.ts,apps/core/tests/e2e/background-restart.test.ts --task="unit phase-1d-backend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
