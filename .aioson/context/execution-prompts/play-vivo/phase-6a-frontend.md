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

# Unit contract — play-vivo / phase-6a-frontend

- Feature: play-vivo
- Lane: frontend (write paths: apps/panel/app/?panel?/**, apps/panel/app/globals.css, apps/panel/components/features/background/**, apps/panel/components/ui/drawer.tsx, apps/panel/components/features/Sidebar.tsx, apps/panel/components/features/ShellLayout.tsx, apps/panel/lib/background-actions.ts, apps/panel/lib/background-format.ts, apps/panel/lib/background-view.ts, apps/panel/lib/nav-items.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/tests/lib/nav-active-state.test.ts, apps/panel/tests/lib/background-heartbeat.test.ts, apps/panel/tests/lib/clock-staff.test.ts, apps/panel/tests/lib/background-actions.test.ts, apps/panel/tests/lib/background-format.test.ts, apps/panel/tests/lib/background-system-tasks.test.ts, apps/panel/tests/lib/background-runs-screen.test.ts, apps/panel/tests/lib/run-detail-drawer.test.ts, apps/panel/tests/lib/shell-responsive-nav.test.ts, apps/panel/tests/lib/attention-block.test.ts, apps/panel/tests/lib/app-schedules-tab.test.ts, apps/panel/tests/lib/app-limits-drawer.test.ts, apps/panel/tests/lib/app-workers-tab.test.ts, apps/panel/tests/lib/app-queues-tab.test.ts, .aioson/qa/walkthroughs/play-vivo/**)
- Phase: 6a-frontend — wave 11 of 21
- Scope: CAP-pv-hosted-heartbeat (AC-pv-47 contra IF-pv-03)
- Capabilities: CAP-pv-hosted-heartbeat
- Acceptance criteria: AC-pv-47
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-06, AC-pv-07
- Allowed files (create/modify ONLY these):
  - apps/panel/components/features/background/HeartbeatStatus.tsx
  - apps/panel/tests/lib/background-heartbeat.test.ts
  - apps/panel/i18n/messages/pt-BR.json
  - apps/panel/i18n/messages/en.json
  - .aioson/qa/walkthroughs/play-vivo/hosted-heartbeat.json
- Done when: `pnpm --filter @aioson-play-online/panel test` verde (variante hospedada sem comando)
- Verification:
  - `pnpm --filter @aioson-play-online/panel test` verde (variante hospedada sem comando)
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-06 | CAP-pv-hosted-heartbeat | Num Play hospedado ativo, as agendas rodam a cada minuto com a batida entregue pelo operador; ao suspender o tenant, as agendas aparecem pausadas com "instalação suspensa" e nenhuma execução nova surge; ao retomar, voltam pela política de execução perdida (RULE-pv-10) | teste focado do reconciliador + smoke no bench de hospedagem |
| AC-pv-07 | CAP-pv-hosted-heartbeat | A CLI do operador mostra, por tenant, a hora da última batida entregue, e indica os tenants ativos sem batida há mais de 5 minutos | teste focado da CLI do hosting |
| AC-pv-47 | CAP-pv-hosted-heartbeat | Num Play hospedado, o Marca-passo mostra que a batida vem do operador; quando ela para, a tela mostra "Atrasado" ou "Parado" e orienta a falar com o operador, sem o comando de reparo de linha de comando | smoke de browser no Play hospedado do bench |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-hosted-heartbeat | 6 | apps/panel/app/api/health/route.ts, apps/panel/lib/probe-auth.ts, apps/panel/app/api/heartbeat/route.ts, apps/panel/tests/lib/heartbeat-route.test.ts, apps/core/src/background/heartbeat.ts, apps/core/src/background/engine.ts, apps/core/tests/background/heartbeat.test.ts, apps/panel/components/features/background/HeartbeatStatus.tsx, apps/panel/tests/lib/background-heartbeat.test.ts, apps/hosting/src/reconciler.ts, apps/hosting/src/provisioner.ts, apps/hosting/src/tenant-directory.ts, apps/hosting/prisma/schema.prisma, apps/hosting/prisma/migrations/202610010001_tenant_heartbeat/migration.sql, apps/hosting/src/cli/commands/tenant-list.ts, apps/hosting/tests/reconciler.test.ts, apps/hosting/tests/provisioner.test.ts, apps/hosting/tests/tenant-list.test.ts, docker/release/entrypoint.sh, docker/hosting/README.md, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, .aioson/qa/walkthroughs/play-vivo/hosted-heartbeat.json | pnpm --filter @aioson-play-online/hosting test` (reconciler, provisioner, tenant-list citando AC-pv-06, AC-pv-07) + `pnpm --filter @aioson-play-online/core test` (heartbeat citando AC-pv-06, AC-pv-47) + `pnpm --filter @aioson-play-online/panel test` (heartbeat-route, background-heartbeat citando AC-pv-47) + imagem reconstruída e bancada `docker/hosting`: tenant ativo batendo, `play-hosting tenant-list`, suspender e retomar, roteiro `hosted-heartbeat.json |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pv-hosted-heartbeat | modify | apps/panel/app/api/health/route.ts | Importa a checagem de `apps/panel/lib/probe-auth.ts |
| CAP-pv-hosted-heartbeat | create | apps/panel/lib/probe-auth.ts | bearerMatches(header, token)` em tempo constante |
| CAP-pv-hosted-heartbeat | create | apps/panel/app/api/heartbeat/route.ts | POST` com `Bearer PLAY_PROBE_TOKEN` e `{ installationState }` → `background.beat` com `source: 'operator'`; 401 sem token; 503 com o core fora |
| CAP-pv-hosted-heartbeat | create | apps/panel/tests/lib/heartbeat-route.test.ts | Sem token 401, token errado 401, repasse com origem `operator` e estado, core fora 503 |
| CAP-pv-hosted-heartbeat | create | apps/core/src/background/heartbeat.ts | Modo `hosted`, estado `suspended` da última batida do operador, sem comando de reparo |
| CAP-pv-hosted-heartbeat | create | apps/core/src/background/engine.ts | Sem materialização enquanto suspenso; agendas mostradas pausadas com "instalação suspensa" |
| CAP-pv-hosted-heartbeat | create | apps/core/tests/background/heartbeat.test.ts | Hospedado sem comando de reparo; suspenso sem execução; retomada aplica a política de execução perdida (AC-pv-06, AC-pv-47) |
| CAP-pv-hosted-heartbeat | create | apps/panel/components/features/background/HeartbeatStatus.tsx | Variante hospedada: "a batida vem do operador", orienta falar com ele, sem comando |
| CAP-pv-hosted-heartbeat | create | apps/panel/tests/lib/background-heartbeat.test.ts | Variante hospedada Atrasado e Parado sem comando (AC-pv-47) |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/src/reconciler.ts | Bate cada tenant ativo no mesmo passe e grava a hora da batida entregue |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/src/provisioner.ts | beat(tenant, state)` no painel do tenant; `suspend` manda `suspended` antes de parar, sem bloquear quando o tenant não responde |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/src/tenant-directory.ts | recordHeartbeat(id, at) |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/prisma/schema.prisma | lastHeartbeatAt DateTime?` (`last_heartbeat_at`) |
| CAP-pv-hosted-heartbeat | create | apps/hosting/prisma/migrations/202610010001_tenant_heartbeat/migration.sql | Coluna aditiva, reverso no cabeçalho |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/src/cli/commands/tenant-list.ts | Coluna da última batida; ativo sem batida há mais de 5 min marcado; `lastHeartbeatAt` e `heartbeatStale` no JSON |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/tests/reconciler.test.ts | Ativo recebe batida e grava a hora; suspenso não recebe (AC-pv-06) |
| CAP-pv-hosted-heartbeat | modify | apps/hosting/tests/provisioner.test.ts | suspend` manda `suspended` antes de parar; tenant fora do ar não bloqueia |
| CAP-pv-hosted-heartbeat | create | apps/hosting/tests/tenant-list.test.ts | Coluna, marca de parado acima de 5 min e JSON (AC-pv-07) |
| CAP-pv-hosted-heartbeat | modify | docker/release/entrypoint.sh | PLAY_HEARTBEAT_SOURCE` com padrão `operator` no `.env |
| CAP-pv-hosted-heartbeat | modify | docker/hosting/README.md | Batida do operador, como conferir e o que a suspensão faz |
| CAP-pv-hosted-heartbeat | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | background.heartbeat.hosted.* |
| CAP-pv-hosted-heartbeat | create | .aioson/qa/walkthroughs/play-vivo/hosted-heartbeat.json | Tenant ativo Batendo pelo operador; reconciliador parado → Atrasado e Parado sem comando; suspender e retomar |

## Plan section for this phase (from the plan)

## Phase 6 — O Play hospedado bate pelo operador, para sob suspensão e o operador vê quem parou

- CAP/AC: CAP-pv-hosted-heartbeat (AC-pv-06, AC-pv-07, AC-pv-47); RULE-pv-10; BR-pv-15, BR-pv-17.
- User-visible outcome: na bancada `docker/hosting`, um tenant ativo mostra no Marca-passo "Batendo" com "a batida vem do operador" e as agendas do `bg-probe` rodam a cada minuto; parar o `hosting-api` leva o tenant a "Atrasado" e "Parado" com a orientação de falar com o operador, sem comando; `play-hosting tenant-list` mostra a última batida e marca o tenant parado há mais de 5 min; suspender o tenant não gera execução e as agendas aparecem pausadas com "instalação suspensa"; retomar aplica a política de execução perdida.
- Implementation: (1) `probe-auth.ts`, rota `/api/heartbeat`, `health/route.ts` usando a checagem; (2) modo hospedado e estado suspenso no `heartbeat.ts` e no motor; variante hospedada do `HeartbeatStatus`; (3) migration do hosting, `recordHeartbeat`, batida no reconciliador, `suspend` com a batida `suspended`, coluna no `tenant-list`; (4) `PLAY_HEARTBEAT_SOURCE` no `entrypoint.sh`; (5) README do hosting e roteiro `hosted-heartbeat.json`.
- Create/modify/reuse/retire: linhas de CAP-pv-hosted-heartbeat.
- Verification: `pnpm --filter @aioson-play-online/hosting test && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm build` + `docker build -f docker/release/Dockerfile -t play-online:dev .` + stack `docker/hosting` com um tenant novo: `bg-probe` instalado e batendo; `docker stop` do `hosting-api` por 6 min e roteiro `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/hosted-heartbeat.json --url=<painel do tenant> --slug=play-vivo --cdp=http://127.0.0.1:9222`; `play-hosting tenant-list` e `--json`; `play-hosting tenant-suspend <slug> --reason teste` e `tenant-resume <slug>` com as execuções perdidas no histórico.
- Done when: AC-pv-06, AC-pv-07 e AC-pv-47 observáveis na bancada de hospedagem.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Prototype: .aioson/briefings/play-vivo/prototype.html (114 KB) — the visual contract for the UI files of this unit; a unit without UI files never opens it.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/panel/components/features/background/HeartbeatStatus.tsx,apps/panel/tests/lib/background-heartbeat.test.ts,apps/panel/i18n/messages/pt-BR.json,apps/panel/i18n/messages/en.json,.aioson/qa/walkthroughs/play-vivo/hosted-heartbeat.json --task="unit phase-6a-frontend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
