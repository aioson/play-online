# Browser walkthrough — ai-platform-card

- Verdict: **PASS** (25/25 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:18443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/gateway-ia-central/ai-platform-card.json (sha256 7e547dc1a9fc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/gateway-ia-central/ai-platform-card.json --url=https://play.127-0-0-1.sslip.io:18443 --slug=gateway-ia-central --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 3 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-GIC-23 | PASS | 6, 7, 8, 9, 23 |  |
| AC-GIC-24 | PASS | 10, 12, 13, 14, 16, 17, 19, 20, 21, 22 |  |
| AC-GIC-07 | PASS | 19 |  |
| AC-GIC-01 | PASS | 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:18443/login
- Trigger: filled role=textbox[name="Email"] with "cliente.imagem@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "IA da plataforma" found 1×; "Sem credencial" found 1×; "Este app ainda não tem a credencial da IA da plataforma" found 1×; eval → false; "Reconectar IA — free-deck" found 1×; "reinicia o app com ela" found 1×; "Sem credencial" found 1×; "O app foi reiniciado com a credencial nova" found 1×; "Ativa" found 1×; eval → false
- Visible result: page shows "IA da plataforma"; page shows "Sem credencial"; page shows "Este app ainda não tem a credencial da IA da plataforma"; page shows "Reconectar IA — free-deck"; page shows "reinicia o app com ela"; page shows "Sem credencial"; page shows "O app foi reiniciado com a credencial nova"; page shows "Ativa"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:18443/login | 147 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente.imagem@simulacao.test" | 52 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 9 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 55 |
| 4 | wait |  | ok | waited 8000ms | 8004 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:18443/apps/free-deck | 125 |
| 6 | expect | AC-GIC-23 | ok | "IA da plataforma" found 1× | 46 |
| 7 | expect | AC-GIC-23 | ok | "Sem credencial" found 1× | 7 |
| 8 | expect | AC-GIC-23 | ok | "Este app ainda não tem a credencial da IA da plataforma" found 1× | 3 |
| 9 | eval | AC-GIC-23 | ok | eval → false | 6 |
| 10 | click role=button[name="Reconectar IA"] | AC-GIC-24 | ok | click role=button[name="Reconectar IA"] | 49 |
| 11 | wait |  | ok | waited 800ms | 813 |
| 12 | expect | AC-GIC-24 | ok | "Reconectar IA — free-deck" found 1× | 4 |
| 13 | expect | AC-GIC-24 | ok | "reinicia o app com ela" found 1× | 3 |
| 14 | click role=button[name="Cancelar"] | AC-GIC-24 | ok | click role=button[name="Cancelar"] | 32 |
| 15 | wait |  | ok | waited 1000ms | 1002 |
| 16 | expect | AC-GIC-24 | ok | "Sem credencial" found 1× | 3 |
| 17 | click role=button[name="Reconectar IA"] | AC-GIC-24 | ok | click role=button[name="Reconectar IA"] | 24 |
| 18 | wait |  | ok | waited 800ms | 813 |
| 19 | click xpath=//button[@data-ai-platform-confirm] | AC-GIC-24, AC-GIC-07 | ok | click xpath=//button[@data-ai-platform-confirm] | 22 |
| 20 | wait | AC-GIC-24 | ok | "IA reconectada" appeared | 823 |
| 21 | expect | AC-GIC-24 | ok | "O app foi reiniciado com a credencial nova" found 1× | 2 |
| 22 | expect | AC-GIC-24, AC-GIC-01 | ok | "Ativa" found 1× | 3 |
| 23 | eval | AC-GIC-23 | ok | eval → false | 1 |
| 24 | snapshot |  | ok | aria snapshot: 86 lines (preview 60) | 20 |

## Network: 58 requests, 17 failed

