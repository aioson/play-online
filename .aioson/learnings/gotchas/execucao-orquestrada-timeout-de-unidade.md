---
title: "Timeout de unidade de 10 min mata a lane no meio — e mexer nele recomeça a run"
scope: [agent-execution, execution-run, timeout, execution-roles, autopilot]
paths:
  - .aioson/config/execution-roles.json
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (primeira execução orquestrada real do repo)
aioson_version: 1.64.0
status: contornado por config; correção de origem planejada em C:/dev/aioson/plans/execucao-orquestrada-permissoes-e-recuperacao.md
---

# A lane morre de relógio, não de erro

## O sintoma

Com as lanes finalmente rodando desatendidas, a onda 1 morreu assim:

```
wave 1 · phase-1-backend  · dev: timeout claude/claude-opus-5 (timeout)
wave 1 · phase-1-frontend · dev: timeout codex/gpt-5.6-sol   (timeout)
wave 1: decision_required — decisions: phase-1-backend, phase-1-frontend
```

Nenhum erro do worker. Os dois estavam escrevendo arquivos até serem mortos.

## A causa

`execution-run.js:71`: `DEFAULT_UNIT_TIMEOUT_MS = 600000` — **10 minutos por
processo**. É o orçamento de um comando, não o de um worker implementando uma
fase de 7 arquivos em `reasoning_effort: max`.

## O contorno

`.aioson/config/execution-roles.json`:

```json
"execution": { "unit_timeout_ms": 14400000 }
```

**4h é o teto do schema** (`lib/execution-roles.js:51`,
`MAX_UNIT_TIMEOUT_MS = 4 * 60 * 60 * 1000`). Não existe valor para "sem limite":
`execution-run.js:723` faz `preflight.unitTimeoutMs || DEFAULT_...`, então `0` é
falsy e cai de volta nos 10 minutos.

## A pegadinha que vem junto

Editar `execution-roles.json` com a run no ar **invalida o plano compilado**:

```
✗ plan: roles_changed: .aioson/config/execution-roles.json changed after compilation
```

E `execution:compile` troca o `plan_digest`, que o `--resume` compara. Ou seja:
mexer no orçamento de tempo obriga a **recompilar e recomeçar do zero**.

Os arquivos que as lanes escreveram sobrevivem no worktree; o ledger, as decisões
e o progresso de onda, não.

**Portanto: decida o `unit_timeout_ms` ANTES de subir a run.** Ele não é ajustável
em voo.

## Sequência que funciona

```bash
# 1. orçamento primeiro
#    edite .aioson/config/execution-roles.json → execution.unit_timeout_ms
# 2. recompile
aioson execution:compile . --feature=<slug>
# 3. preflight
aioson execution:run . --feature=<slug> --preflight --json
# 4. suba
aioson execution:run . --feature=<slug>
```

Relacionado: [[execucao-orquestrada-lane-codex-pede-aprovacao]], [[execucao-orquestrada-lease-run-lease-held]]
