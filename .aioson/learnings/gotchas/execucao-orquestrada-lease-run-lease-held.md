---
title: "run_lease_held não é conflito: a lease expira sozinha em 30s"
scope: [agent-execution, execution-run, lease, recuperacao]
paths:
  - .aioson/context/agent-execution-state-{slug}.json.lock
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (primeira execução orquestrada real do repo)
aioson_version: 1.64.0
status: comportamento entendido; melhoria de mensagem planejada em C:/dev/aioson/plans/execucao-orquestrada-permissoes-e-recuperacao.md
---

# `run_lease_held` depois de matar uma execução

## O sintoma

Depois de interromper um `aioson execution:run` (Ctrl-C, kill, crash), o
`--resume` recusa:

```
Execution refused (run_lease_held): another execution run or a direct
agent:execution:dispatch holds this feature
```

A mensagem diz que **outra execução segura a feature**. Não segura. A run morreu.

## O que está acontecendo

`src/agent-execution/dispatcher.js`: `LEASE_MS = 30000`. O `execution:run`
adquire uma lease de 30s em
`.aioson/context/agent-execution-state-{slug}.json.lock` e a renova a cada 10s
enquanto vive. Quando o processo morre, ninguém renova — mas o arquivo fica, com
até 30 segundos de validade restante.

`acquireLease` já sabe lidar com isso: se `expires_at` já passou, ele apaga o
lock e adquire. O que falta é só **tempo**.

## O certo a fazer

Esperar ~30 segundos e rodar `--resume` de novo. Só isso.

Apagar o `.lock` na mão funciona e foi o que se fez nesta sessão, mas é
estritamente pior: se a run **não** estiver morta, apagar o lock põe duas
execuções escrevendo nos mesmos arquivos. A mensagem induz a essa saída errada
porque não diz que a lease expira — é o defeito de UX registrado no plano de
origem.

## Antes de esperar, confira que morreu mesmo

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match 'execution:run|codex.js exec|claude.exe --print' } |
  Select-Object ProcessId, CommandLine
```

Matar o pai (`aioson.js execution:run`) leva os filhos junto neste ambiente —
verificado nesta sessão: `taskkill /PID <pai> /F` e os `codex`/`claude` já não
existiam.

## O que o motor faz sozinho no resume

Não é preciso consertar o estado. O `--resume` detecta unidade morta no meio e
registra o achado, devolvendo-a para a fila:

```
finding: interrupted_unit — phase-1-backend (dev) was interrupted mid-process
in a previous run — reclaimed to pending; it re-runs from its own prompt
```

O trabalho parcial que a lane já tinha escrito em disco permanece; a unidade
recomeça do próprio prompt. Não editar `execution-state-{slug}.json` na mão.

Relacionado: [[execucao-orquestrada-lane-codex-pede-aprovacao]]
