---
title: "Lane codex trava pedindo aprovação: o adapter ignora a própria tabela de capacidade"
scope: [agent-execution, execution-run, lanes, codex, autopilot]
paths:
  - .aioson/context/agent-execution-project-deploy-channel.json
  - .aioson/config/execution-roles.json
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (primeira execução orquestrada real do repo)
aioson_version: 1.64.0
status: contornado localmente; correção de origem planejada em C:/dev/aioson/plans/execucao-orquestrada-permissoes-e-recuperacao.md
---

# Lane `codex` trava pedindo aprovação numa execução orquestrada

## O sintoma

`aioson execution:run . --feature=<slug>` sobe as lanes, a lane `claude` trabalha
sozinha, e a lane `codex` **fica pedindo confirmação o tempo todo**. Numa execução
que existe justamente para rodar desatendida — à noite, com o dono dormindo — isso
não é lentidão, é a execução não acontecer.

O log do `execution:run` não denuncia: ele mostra `dev: started codex/<model>` e
fica em silêncio, porque a lane está viva, só bloqueada.

## A causa

`execution-run.js` pede `sandbox_mode: 'workspace-write'` para todo lane worker.
Cada adapter traduz esse modo para os argumentos do seu CLI, e **três dos quatro
adapters consultam a tabela de capacidade** `src/lib/tool-capabilities.js`:

| Adapter | `workspace-write` vira |
|---|---|
| `claude.js` | `TOOL_CAPS.claude.yolo_args` → `--dangerously-skip-permissions` |
| `kimi.js` | `TOOL_CAPS.kimi.yolo_args` → `--auto` |
| `qwen.js` | `TOOL_CAPS.qwen.yolo_args` → `--yolo` |
| `codex.js` | `['--sandbox','workspace-write']` — **não olha a tabela** |

A tabela já declara `codex.yolo_args = ['--dangerously-bypass-approvals-and-sandbox']`.
O adapter é o único ponto que a ignora. E `codex exec --sandbox workspace-write`
continua roteando escalonamento por política de aprovação — daí o pedido a cada
comando.

`opencode.js` é pior no mesmo eixo: **ignora `sandbox_mode` inteiro**. Como
`delegation.js` pede `read-only` para o pesquisador isolado, uma delegação
hospedada em opencode roda com permissão padrão de escrita.

## O contorno (o que foi feito nesta sessão)

Patch no pacote instalado globalmente:

```
C:\Program Files\nodejs\node_modules\@jaimevalasek\aioson\src\agent-execution\adapters\codex.js
```

```diff
- ...(i.sandbox_mode==='workspace-write'?['--sandbox','workspace-write']:[]),
+ ...(i.sandbox_mode==='workspace-write'?['--dangerously-bypass-approvals-and-sandbox']:[]),
```

Backup em `codex.js.aioson-bak`. Depois: matar o `execution:run` e os processos
filhos, esperar a lease expirar (≤30s) e `execution:run --resume`. O motor
reclama as unidades interrompidas sozinho (`finding: interrupted_unit`) e as
re-executa do próprio prompt — não é preciso mexer no estado.

**Este patch morre no próximo `aioson update`.** Se a lane voltar a pedir
aprovação depois de uma atualização, é isto de novo.

## Como confirmar em 10 segundos

Com a run no ar, olhar o argv do processo:

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match 'codex.js exec' } |
  Select-Object -ExpandProperty CommandLine
```

Tem `--dangerously-bypass-approvals-and-sandbox` → desatendido.
Tem `--sandbox workspace-write` → vai travar.

## O que isso custa saber

O modo de permissão do lane worker **não é configurável por projeto**:
`sandbox_mode` está cravado em `execution-run.js`, e `execution-roles.json` só
carrega `host`, `model` e `reasoning_effort`. Não existe caminho pelo projeto —
só patch no pacote instalado. É a lacuna que o plano de origem fecha.

Relacionado: [[execucao-orquestrada-lease-run-lease-held]]
