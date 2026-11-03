# Browser walkthrough — operator-consumption

- Verdict: **PASS** (32/32 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:18443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/gateway-ia-central/operator-consumption.json (sha256 351edb85a6ea)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/gateway-ia-central/operator-consumption.json --url=https://play.127-0-0-1.sslip.io:18443 --slug=gateway-ia-central --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 9 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-GIC-19 | PASS | 7, 8, 9, 10, 11 |  |
| AC-GIC-21 | PASS | 13, 14, 15, 16, 18, 24, 26 |  |
| AC-GIC-18 | PASS | 19, 21, 23, 24, 25, 28, 30 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:18443/login
- Trigger: filled role=textbox[name="Email"] with "cliente.imagem@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io:18443/settings/llm; "Consumo" found 1×; "cliente.imagem@simulacao.test" found 3×; "VPS · 01a07b4b-0026-7418-8c45-f6f79f309504" found 2×; "Franquia" found 7×; "Entregas pendentes" found 7×; "Pausar IA — cliente.imagem@simulacao.test · free-deck" found 1×; "É reversível" found 1×; role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] count = 1; role=button[name="Retomar IA de cliente.imagem@simulacao.test em free-deck"] count = 1; "Pausada" found 1×; "Retomar IA — cliente.imagem@simulacao.test · free-deck" found 1×; role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] count = 1
- Visible result: url contains "/settings/llm"; page shows "Consumo"; page shows "cliente.imagem@simulacao.test"; page shows "VPS · 01a07b4b-0026-7418-8c45-f6f79f309504"; page shows "Franquia"; page shows "Entregas pendentes"; page shows "Pausar IA — cliente.imagem@simulacao.test · free-deck"; page shows "É reversível"; role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] = 1; role=button[name="Retomar IA de cliente.imagem@simulacao.test em free-deck"] = 1; page shows "Pausada"; page shows "Retomar IA — cliente.imagem@simulacao.test · free-deck"; role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] = 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:18443/login | 188 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente.imagem@simulacao.test" | 61 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 57 |
| 4 | wait |  | ok | waited 8000ms | 8006 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:18443/settings/llm | 124 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io:18443/settings/llm | 1 |
| 7 | expect | AC-GIC-19 | ok | "Consumo" found 1× | 49 |
| 8 | expect | AC-GIC-19 | ok | "cliente.imagem@simulacao.test" found 3× | 7 |
| 9 | expect | AC-GIC-19 | ok | "VPS · 01a07b4b-0026-7418-8c45-f6f79f309504" found 2× | 4 |
| 10 | expect | AC-GIC-19 | ok | "Franquia" found 7× | 4 |
| 11 | expect | AC-GIC-19 | ok | "Entregas pendentes" found 7× | 3 |
| 12 | snapshot |  | ok | aria snapshot: 136 lines (preview 80) | 32 |
| 13 | click role=button[name="Pausar IA de cliente.imagem@simulacao.test… | AC-GIC-21 | ok | click role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] | 34 |
| 14 | expect | AC-GIC-21 | ok | "Pausar IA — cliente.imagem@simulacao.test · free-deck" found 1× | 3 |
| 15 | expect | AC-GIC-21 | ok | "É reversível" found 1× | 3 |
| 16 | click role=button[name="Cancelar"] | AC-GIC-21 | ok | click role=button[name="Cancelar"] | 54 |
| 17 | wait |  | ok | waited 1000ms | 1001 |
| 18 | expect role=button[name="Pausar IA de cliente.imagem@simulacao.test… | AC-GIC-21 | ok | role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] count = 1 | 4 |
| 19 | click role=button[name="Pausar IA de cliente.imagem@simulacao.test… | AC-GIC-18 | ok | click role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] | 26 |
| 20 | wait |  | ok | waited 800ms | 801 |
| 21 | click xpath=//button[@data-usage-confirm='pause'] | AC-GIC-18 | ok | click xpath=//button[@data-usage-confirm='pause'] | 30 |
| 22 | wait |  | ok | waited 3000ms | 3014 |
| 23 | expect role=button[name="Retomar IA de cliente.imagem@simulacao.tes… | AC-GIC-18 | ok | role=button[name="Retomar IA de cliente.imagem@simulacao.test em free-deck"] count = 1 | 3 |
| 24 | expect | AC-GIC-18, AC-GIC-21 | ok | "Pausada" found 1× | 3 |
| 25 | click role=button[name="Retomar IA de cliente.imagem@simulacao.tes… | AC-GIC-18 | ok | click role=button[name="Retomar IA de cliente.imagem@simulacao.test em free-deck"] | 30 |
| 26 | expect | AC-GIC-21 | ok | "Retomar IA — cliente.imagem@simulacao.test · free-deck" found 1× | 3 |
| 27 | wait |  | ok | waited 800ms | 804 |
| 28 | click xpath=//button[@data-usage-confirm='resume'] | AC-GIC-18 | ok | click xpath=//button[@data-usage-confirm='resume'] | 28 |
| 29 | wait |  | ok | waited 3000ms | 3005 |
| 30 | expect role=button[name="Pausar IA de cliente.imagem@simulacao.test… | AC-GIC-18 | ok | role=button[name="Pausar IA de cliente.imagem@simulacao.test em free-deck"] count = 1 | 3 |
| 31 | snapshot |  | ok | aria snapshot: 136 lines (preview 80) | 14 |

## Network: 56 requests, 10 failed

