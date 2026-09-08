---
title: "QA de lane cai com `spawn ENAMETOOLONG` no Windows quando o report do dev é grande"
scope: [agent-execution, execution-run, lanes, qa, windows]
paths:
  - .aioson/context/execution-state-{slug}.json
  - .aioson/context/reports/{slug}/{run}/{unit}.json
discovered_at: 2026-09-07
discovered_in: play-online-cloud (onda 9, unidade phase-5-backend-integration)
aioson_version: 1.64.0
status: contornado com `execution:decide --choice=skip-qa`; correção de origem pertence ao aioson (spawn do prompt por arquivo/stdin)
---

# O QA da lane "crasha" e o `retry` crasha de novo

## O sintoma

```
wave 9 · phase-5-backend-integration: qa crashed (engine_error)
```

Sem log do worker, sem report de QA. `execution:decide --choice=retry` e
`--resume` reproduzem o mesmo `engine_error` em segundos — o worker nunca
chegou a nascer.

## A causa

`execution-state-{slug}.json` guarda o erro do spawn:

```
"error": "spawn ENAMETOOLONG"
```

O prompt do QA de lane é passado ao CLI do host **como argumento de linha de
comando**, e ele embute o report do dev da unidade. Quando esse report é
grande — aqui carregava o roteiro replayável de 136 passos e o de 60 —, o
comando estoura o limite de argumentos do Windows (~32 KB) e o Node devolve
`ENAMETOOLONG` antes de qualquer processo existir.

Só o QA cai porque é ele que recebe o report inteiro no prompt; o dev da
mesma unidade rodou normalmente.

## O contorno

1. Conferir a causa: `grep -o '"error": "[^"]*' .aioson/context/execution-state-<slug>.json`.
2. `aioson execution:decide . --feature=<slug> --unit=<unidade> --choice=skip-qa`
   e `execution:run --resume`. O `@qa` independente do handoff cobre a unidade;
   registre no dossiê que o QA de lane dela não rodou e por quê.

Encurtar o report do dev (menos evidência inline, mais caminhos de arquivo)
também evita o estouro, mas é o worker que decide o tamanho do que escreve.

Relacionado: [[execucao-orquestrada-lane-codex-pede-aprovacao]], [[execucao-orquestrada-lease-run-lease-held]]
