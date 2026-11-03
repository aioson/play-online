# Browser walkthrough — play-vivo-smoke

- Verdict: **PASS** (25/25 steps executed ok)
- Target: file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html (file, scope prototype)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/briefings/play-vivo/walkthrough-smoke.json (sha256 e1738cdee64f)
- Replay: `aioson browser:run . --script=.aioson/briefings/play-vivo/walkthrough-smoke.json --file=.aioson/briefings/play-vivo/prototype.html --slug=play-vivo --prototype`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| PROM-07 | PASS | 3, 5 |  |
| PROM-04 | PASS | 8, 9, 10, 11, 12, 13 |  |
| PROM-03 | PASS | 16, 17, 20, 21, 22 |  |
| PROM-05 | PASS | 20, 21, 22 |  |

## Production-path smoke (derived)

- Entry: file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html
- Trigger: click role=button[name="Pular o tour"]
- Real boundary: (no boundary step proven)
- State change: eval → #/apps/atendimento/agendas; eval → #/execucoes; eval → #/celular; eval → #/execucoes?state=empty
- Visible result: visible: role=dialog; visible: css=[data-aioson-primary]; page shows "processar-fila foi para a fila"; page shows "Pausar processar-fila?"; page shows "processar-fila está pausada"; page shows "Retentativa de processar-outbox na fila"; page shows "whatsapp-qr está rodando"; page shows "Nenhuma execução ainda"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html | 347 |
| 1 | wait |  | ok | "Pauta do relógio" appeared | 44 |
| 2 | wait role=button[name="Pular o tour"] |  | ok | role=button[name="Pular o tour"] is visible | 844 |
| 3 | expect | PROM-07 | ok | role=dialog is visible | 3 |
| 4 | click role=button[name="Pular o tour"] |  | ok | click role=button[name="Pular o tour"] | 50 |
| 5 | expect | PROM-07 | ok | css=[data-aioson-primary] is visible | 2 |
| 6 | eval |  | ok | eval → #/apps/atendimento/agendas | 6 |
| 7 | wait role=button[name="Ajustar processar-fila"] |  | ok | role=button[name="Ajustar processar-fila"] is visible | 10 |
| 8 | click role=button[name="Rodar agora"]>>first | PROM-04 | ok | click role=button[name="Rodar agora"]>>first | 35 |
| 9 | expect | PROM-04 | ok | "processar-fila foi para a fila" found 1× | 5 |
| 10 | click role=button[name=/Pausar/]>>first | PROM-04 | ok | click role=button[name=/Pausar/]>>first | 40 |
| 11 | expect | PROM-04 | ok | "Pausar processar-fila?" found 1× | 2 |
| 12 | click role=button[name="Pausar agenda"] | PROM-04 | ok | click role=button[name="Pausar agenda"] | 34 |
| 13 | expect | PROM-04 | ok | "processar-fila está pausada" found 1× | 2 |
| 14 | eval |  | ok | eval → #/execucoes | 4 |
| 15 | wait role=button[name="Ver saída"] |  | ok | role=button[name="Ver saída"] is visible | 20 |
| 16 | click role=button[name="Retentar"]>>first | PROM-03 | ok | click role=button[name="Retentar"]>>first | 39 |
| 17 | expect | PROM-03 | ok | "Retentativa de processar-outbox na fila" found 1× | 4 |
| 18 | eval |  | ok | eval → #/celular | 1 |
| 19 | wait |  | ok | "Prévia · painel instalado no celular" appeared | 15 |
| 20 | click role=button[name="Religar"]>>first | PROM-03, PROM-05 | ok | click role=button[name="Religar"]>>first | 46 |
| 21 | click role=button[name="Religar worker"] | PROM-03, PROM-05 | ok | click role=button[name="Religar worker"] | 32 |
| 22 | expect | PROM-03, PROM-05 | ok | "whatsapp-qr está rodando" found 1× | 1 |
| 23 | eval |  | ok | eval → #/execucoes?state=empty | 2 |
| 24 | expect |  | ok | "Nenhuma execução ainda" found 1× | 3 |

