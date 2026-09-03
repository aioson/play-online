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

# Unit contract — project-deploy-channel / phase-3-frontend

- Feature: project-deploy-channel
- Lane: frontend (write paths: apps/panel/lib/deploy-actions.ts, apps/panel/lib/workspace-role.ts, apps/panel/components/features/DeployChannelCard.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/components/ui/dialog.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts, apps/panel/tests/lib/deploy-gate-dialog.test.ts, apps/panel/tests/lib/deploy-channel-role.test.ts)
- Phase: 3-frontend — wave 3 of 4
- Scope: CAP-pdc-membership-visibility
- Capabilities: CAP-pdc-membership-visibility
- Acceptance criteria: AC-pdc-10, AC-pdc-11, AC-pdc-13
- Allowed files (create/modify ONLY these):
  - apps/panel/lib/workspace-role.ts
  - apps/panel/tests/lib/deploy-channel-role.test.ts
- Done when: `pnpm --filter @aioson-play-online/panel test` verde, com dono e administrador publicando, membro lendo sem publicar, e AC-pdc-10, AC-pdc-11 e AC-pdc-13 citados
- Verification:
  - pnpm --filter @aioson-play-online/panel test` citando AC-pdc-10, AC-pdc-11 e AC-pdc-13, mais smoke com duas contas de papéis diferentes (CAP-pdc-membership-visibility)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pdc-10 | CAP-pdc-membership-visibility | Um usuário que é membro do workspace vinculado à instalação, sem ser dono dele, vê os projetos daquele workspace no painel, e não vê projeto de nenhum outro workspace (RULE-pdc-04, RULE-pdc-07). No dashboard do aioson.com, o mesmo usuário vê os workspaces em que é membro, e não só os que possui | teste automatizado sobre a consulta por associação nos dois pontos + smoke com duas contas |
| AC-pdc-11 | CAP-pdc-membership-visibility | Um usuário sem associação não vê o projeto e não recebe indício da existência dele em nenhuma listagem ou mensagem de erro (RULE-pdc-04) | teste automatizado de negação |
| AC-pdc-13 | CAP-pdc-membership-visibility | Um membro com papel `MEMBER` lê a pendência inteira mas não recebe a ação de publicar, e a superfície diz que a limitação é de papel, não falta de entrega (RULE-pdc-06) | teste automatizado por papel + smoke com duas contas de papéis diferentes |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pdc-membership-visibility | 4 | apps/panel/lib/workspace-role.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | pnpm --filter @aioson-play-online/panel test` citando AC-pdc-10, AC-pdc-11 e AC-pdc-13, mais smoke com duas contas de papéis diferentes |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-pdc-membership-visibility | create | apps/panel/lib/workspace-role.ts | Resolver o papel do usuário no workspace vinculado, com causa própria quando não resolve, negando por omissão |
| CAP-pdc-membership-visibility | create | apps/panel/tests/lib/deploy-channel-role.test.ts | Papéis de dono e administrador publicam, membro lê e não publica, e papel indeterminado nega |

## Plan section for this phase (from the plan)

## Phase 3 — publicar em produção, atrás do gate

- **CAP/AC:** CAP-pdc-migration-notice, CAP-pdc-staged-deploy; AC-pdc-07,
  AC-pdc-08, AC-pdc-09, AC-pdc-14, AC-pdc-17; BR-pdc-04, BR-pdc-05, BR-pdc-07,
  BR-pdc-09, BR-pdc-12
- **User-visible outcome:** o dono lê a exigência de migrate antes de decidir,
  abre o gate, confirma o backup, e o app passa a servir a versão nova com a
  pendência zerada. Falha em qualquer ponto preserva a pendência e diz a causa.
- **Implementation:** o primitivo de modal que falta no design system; o gate com
  os quatro elementos do desktop; a busca do artefato com verificação de
  checksum; origem de artefato no pipeline de deploy, preservando build, restart
  e healthcheck; consumo da pendência escrito no desfecho.
- **Create/modify/reuse/retire:** modify `apps/core/src/lifecycle/deploy.ts`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/panel/components/ui/dialog.tsx`,
  `apps/panel/components/features/DeployGateDialog.tsx`,
  `apps/core/src/delivery/artifact-fetcher.ts`,
  `apps/core/tests/lifecycle/deploy-artifact.test.ts`,
  `apps/panel/tests/lib/deploy-gate-dialog.test.ts`
- **Verification:** `npm test`; depois publicar de verdade no dev-vps contra o
  marketplace simulado, conferindo o app servindo a versão nova no subdomínio
- **Done when:** uma entrega pendente vai a produção pelo painel com o gate
  cumprido; um artefato corrompido não publica e preserva a pendência; e uma
  falha no meio do pipeline deixa o app na versão anterior

## Context contract

- Plan: .aioson/context/implementation-plan-project-deploy-channel.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-project-deploy-channel.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/panel/lib/workspace-role.ts,apps/panel/tests/lib/deploy-channel-role.test.ts --task="unit phase-3-frontend of project-deploy-channel"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
