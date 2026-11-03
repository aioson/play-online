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

# Unit contract — play-vivo / phase-2b-frontend

- Feature: play-vivo
- Lane: frontend (write paths: apps/panel/app/?panel?/**, apps/panel/app/globals.css, apps/panel/components/features/background/**, apps/panel/components/ui/drawer.tsx, apps/panel/components/features/Sidebar.tsx, apps/panel/components/features/ShellLayout.tsx, apps/panel/lib/background-actions.ts, apps/panel/lib/background-format.ts, apps/panel/lib/background-view.ts, apps/panel/lib/nav-items.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/tests/lib/nav-active-state.test.ts, apps/panel/tests/lib/background-heartbeat.test.ts, apps/panel/tests/lib/clock-staff.test.ts, apps/panel/tests/lib/background-actions.test.ts, apps/panel/tests/lib/background-format.test.ts, apps/panel/tests/lib/background-system-tasks.test.ts, apps/panel/tests/lib/background-runs-screen.test.ts, apps/panel/tests/lib/run-detail-drawer.test.ts, apps/panel/tests/lib/shell-responsive-nav.test.ts, apps/panel/tests/lib/attention-block.test.ts, apps/panel/tests/lib/app-schedules-tab.test.ts, apps/panel/tests/lib/app-limits-drawer.test.ts, apps/panel/tests/lib/app-workers-tab.test.ts, apps/panel/tests/lib/app-queues-tab.test.ts, .aioson/qa/walkthroughs/play-vivo/**)
- Phase: 2b-frontend — wave 5 of 21
- Scope: CAP-pv-runs-screen, CAP-pv-attention (AC-pv-19, AC-pv-20, AC-pv-21, AC-pv-42 contra IF-pv-06)
- Capabilities: CAP-pv-runs-screen, CAP-pv-attention
- Acceptance criteria: AC-pv-19, AC-pv-20, AC-pv-21, AC-pv-42
- Other acceptance criteria of these capabilities (context only — sibling units or integration deliver them): AC-pv-22, AC-pv-23, AC-pv-43, AC-pv-44, AC-pv-49
- Allowed files (create/modify ONLY these):
  - apps/panel/app/(panel)/runs/page.tsx
  - apps/panel/components/features/background/RunsSummaryBlocks.tsx
  - apps/panel/components/features/background/AttentionBlock.tsx
  - apps/panel/tests/lib/attention-block.test.ts
  - apps/panel/tests/lib/background-runs-screen.test.ts
  - apps/panel/i18n/messages/pt-BR.json
  - apps/panel/i18n/messages/en.json
  - apps/panel/lib/nav-items.ts
  - apps/panel/tests/lib/two-channel-curation.test.ts
  - apps/panel/tests/lib/nav-active-state.test.ts
- Done when: `pnpm --filter @aioson-play-online/panel test` verde (attention-block, background-runs-screen, navegação)
- Verification:
  - `pnpm --filter @aioson-play-online/panel test` verde (attention-block, background-runs-screen, navegação)
- Verification ownership: ONLY the local Done when / Verification above decides this unit. Capability/phase checks quoted below are deferred integration evidence, not a prerequisite for this unit. Never fail a local unit because a sibling has not yet produced its test or UI. Report the remaining integration checks as messages to integration; do not claim the whole capability passed.

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-19 | CAP-pv-runs-screen | A tela Execuções abre com a pauta do relógio dos últimos 60 minutos (um risco por batida, um vão por batida perdida, uma nota por execução colorida pelo estado), os totais da última hora e uma linha que explica a pauta; tocar numa nota abre o detalhe daquela execução | smoke de browser no painel real |
| AC-pv-20 | CAP-pv-runs-screen | Abaixo da pauta aparecem quatro blocos, com "Precisa de você" dominante: Marca-passo, Agendas dos apps e Filas, cada um levando à tela que resume | smoke de browser no painel real |
| AC-pv-21 | CAP-pv-attention | "Precisa de você" lista falhas definitivas ainda não resolvidas, workers parados por crash-loop e domínios em só-HTTP; cada item tem a ação que o resolve ("Retentar", "Religar", "Manter parado", "Ver logs", "Ver tarefa") e some quando a causa desaparece ou o dono escolhe "Manter parado" (BR-pv-16); uma agenda que volta a falhar reabre um único item; sem itens, mostra que nada precisa do dono | smoke de browser no painel real |
| AC-pv-22 | CAP-pv-runs-screen | A lista filtra por estado, origem (agenda de app ou tarefa do sistema), app e texto da agenda, rota ou saída; mostra "Mostrando N de M", carrega mais 20 de cada vez e, quando execuções novas chegam, mostra o aviso "N execuções novas · mostrar" sem redesenhar a lista sob o cursor | smoke de browser no painel real |
| AC-pv-23 | CAP-pv-runs-screen | O detalhe da execução mostra origem, app, alvo, início no fuso de exibição e em UTC (RULE-pv-03), duração, tentativa, políticas e a saída; permite "Retentar agora" em falha, "Cancelar execução" com confirmação quando rodando ou na fila, e "Copiar saída"; a saída é guardada até um limite fixo por execução e, quando cortada, o detalhe avisa que o trecho final foi mantido | smoke de browser no painel real + teste focado do corte |
| AC-pv-42 | CAP-pv-runs-screen | Execuções, Marca-passo e as abas do app mostram estados de carregando, vazio, erro de leitura com "Tentar de novo" e sem resultado de filtro, cada um com texto que explica o que fazer | smoke de browser no painel real |
| AC-pv-43 | CAP-pv-runs-screen | A 360 px de largura, as telas se recompõem (navegação em faixa, linhas empilhadas, gavetas em tela cheia) sem rolagem horizontal, e todo alvo de toque mede ao menos 44 px | smoke visual com inspeção em viewport de 360 px |
| AC-pv-44 | CAP-pv-runs-screen | Com movimento reduzido no sistema, a pauta e os indicadores param num quadro visível e legível; o anel de foco aparece em todo controle focável; modais e gavetas prendem o foco e fecham com Esc | medição visual + teste de acessibilidade |
| AC-pv-49 | CAP-pv-runs-screen | Com 90 dias de histórico de uma agenda de um minuto (cerca de 130 mil execuções), a primeira página da lista e cada mudança de filtro aparecem em até 2 s no bench VPS | medição no bench VPS (smoke de desempenho) |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pv-runs-screen | 2, 7 | apps/core/src/background/run-queries.ts, apps/core/src/api/routers/background-runs.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/tests/background/run-queries.test.ts, apps/core/tests/api/background-runs-router.test.ts, apps/panel/app/(panel)/runs/page.tsx, apps/panel/components/features/background/RunsSummaryBlocks.tsx, apps/panel/components/features/background/RunsList.tsx, apps/panel/components/features/background/RunFilters.tsx, apps/panel/components/features/background/RunDetailDrawer.tsx, apps/panel/components/ui/drawer.tsx, apps/panel/components/features/background/BackgroundStates.tsx, apps/panel/lib/background-actions.ts, apps/panel/lib/background-view.ts, apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/components/features/ShellLayout.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/tests/lib/nav-active-state.test.ts, apps/panel/app/globals.css, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/background-runs-screen.test.ts, apps/panel/tests/lib/run-detail-drawer.test.ts, apps/panel/tests/lib/shell-responsive-nav.test.ts, .aioson/qa/walkthroughs/play-vivo/runs-screen.json, apps/core/scripts/seed-background-runs.mjs | pnpm --filter @aioson-play-online/core test` (run-queries, background-runs-router citando AC-pv-23) + `pnpm --filter @aioson-play-online/panel test` (background-runs-screen, run-detail-drawer, shell-responsive-nav citando AC-pv-19, AC-pv-20, AC-pv-22, AC-pv-23, AC-pv-42, AC-pv-43, AC-pv-44) + roteiro `runs-screen.json` no `vps` em desktop e 360 px + `node apps/core/scripts/seed-background-runs.mjs` e medição até 2 s (AC-pv-49, Fase 7) |
| CAP-pv-attention | 2, 4 | apps/core/src/background/attention.ts, apps/core/tests/background/attention.test.ts, apps/core/src/api/routers/background-runs.ts, apps/panel/components/features/background/AttentionBlock.tsx, apps/panel/lib/background-actions.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/attention-block.test.ts | pnpm --filter @aioson-play-online/core test` (attention citando AC-pv-21) + `pnpm --filter @aioson-play-online/panel test` (attention-block citando AC-pv-21) + no `vps`: falha final aparece em até uma batida e some quando a próxima termina bem; worker em crash-loop aparece com "Ver logs" (Fase 4) |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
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
| CAP-pv-attention | create | apps/core/src/background/attention.ts | Itens: última falha final por agenda sem sucesso depois (um por agenda), worker em `crash_loop` sem "Manter parado", domínio `http_only_fallback` não removido; cada um com ações |
| CAP-pv-attention | create | apps/core/tests/background/attention.test.ts | Some quando a próxima termina bem, falha nova reabre um item só, domínio some com o certificado, worker some com "Manter parado" ou rodando (AC-pv-21) |
| CAP-pv-attention | create | apps/core/src/api/routers/background-runs.ts | summary` devolve os itens de atenção |
| CAP-pv-attention | create | apps/panel/components/features/background/AttentionBlock.tsx | Itens com "Retentar", "Ver saída", "Ver tarefa", "Religar", "Manter parado", "Ver logs"; vazio diz que nada precisa do dono |
| CAP-pv-attention | create | apps/panel/lib/background-actions.ts | Ações dos itens reaproveitam retentar, tarefa e worker |
| CAP-pv-attention | modify | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | background.attention.* |
| CAP-pv-attention | create | apps/panel/tests/lib/attention-block.test.ts | Cada tipo de item com as ações, vazio, ordem (AC-pv-21) |

## Plan section for this phase (from the plan)

## Phase 2 — A tela Execuções mostra a pauta, os blocos, a lista, o detalhe e o que precisa do dono

- CAP/AC: CAP-pv-runs-screen (AC-pv-19, AC-pv-20, AC-pv-22, AC-pv-23, AC-pv-42, AC-pv-43, AC-pv-44), CAP-pv-attention (AC-pv-21 para falhas definitivas e domínios só-HTTP), CAP-pv-run-engine (AC-pv-45 em retentar e cancelar); RULE-pv-03, RULE-pv-05, RULE-pv-12; BR-pv-07, BR-pv-16.
- User-visible outcome: "Trabalho de fundo › Execuções" abre com a pauta e a linha que a explica, os totais da última hora, quatro blocos com "Precisa de você" em ouro e dominante, e a lista filtrável das execuções das tarefas do sistema. Uma nota da pauta abre a gaveta do detalhe com horário no fuso e em UTC, saída, retentar, cancelar com confirmação e copiar. Uma tarefa que falha até o fim aparece em "Precisa de você" com "Retentar" e "Ver saída" e some quando a próxima termina bem; um domínio só-HTTP aparece com "Ver tarefa". Execuções novas anunciam "N execuções novas · mostrar". A 360 px a navegação vira faixa, as linhas empilham e a gaveta ocupa a tela.
- Implementation: (1) `run-queries.ts`, `attention.ts`, router `background-runs` e registro; (2) `drawer.tsx`; (3) página `/runs`, blocos, atenção, lista, filtros, detalhe, estados, `background-view.ts`; (4) navegação responsiva e item "Execuções"; (5) CSS da pauta, da faixa de falha e da gaveta; (6) i18n e roteiro `runs-screen.json`.
- Create/modify/reuse/retire: linhas de CAP-pv-runs-screen (exceto `seed-background-runs.mjs`, da Fase 7) e de CAP-pv-attention (exceto o item de worker, da Fase 4).
- Verification: `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck` + no `vps`: tarefa forçada a falhar (`cert_retry` com Caddy sem resposta) e roteiro `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/runs-screen.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222` em desktop e 360 px; auditoria com `background_owner_action` de retentar e cancelar.
- Done when: AC-pv-19 a AC-pv-23 e AC-pv-42 a AC-pv-44 observáveis no painel real com dados reais das tarefas.

## Context contract

- Plan: .aioson/context/implementation-plan-play-vivo.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-vivo.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Prototype: .aioson/briefings/play-vivo/prototype.html (114 KB) — the visual contract for the UI files of this unit; a unit without UI files never opens it.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/panel/app/(panel)/runs/page.tsx,apps/panel/components/features/background/RunsSummaryBlocks.tsx,apps/panel/components/features/background/AttentionBlock.tsx,apps/panel/tests/lib/attention-block.test.ts,apps/panel/tests/lib/background-runs-screen.test.ts,apps/panel/i18n/messages/pt-BR.json,apps/panel/i18n/messages/en.json,apps/panel/lib/nav-items.ts,apps/panel/tests/lib/two-channel-curation.test.ts,apps/panel/tests/lib/nav-active-state.test.ts --task="unit phase-2b-frontend of play-vivo"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
