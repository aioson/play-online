# Browser walkthrough — qa3-auth-down

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-auth-down.json (sha256 bf6431082c8d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-auth-down.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-02 | PASS | 1, 2 |  |
| AC-ASE-03 | PASS | 3 |  |
| AC-ASE-15 | PASS | 10, 11, 12, 13, 15 |  |
| AC-ASE-11 | PASS | 10, 12, 15 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200
- State change: "Origem pendente" found 1×
- Visible result: page shows "Parado"; page shows "desconhecida"; page shows "O serviço Auth está fora do ar"; enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; page shows "a origem não foi registrada no Auth"; visible: role=button[name="Registrar origem de novo"]; page shows "Origem pendente"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 139 |
| 1 | expect | AC-ASE-02 | ok | "Parado" found 1× | 38 |
| 2 | expect | AC-ASE-02 | ok | "desconhecida" found 1× | 3 |
| 3 | expect | AC-ASE-03 | ok | "O serviço Auth está fora do ar" found 1× | 2 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 88 |
| 5 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 44 |
| 6 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa3.127-0-0-1.sslip.io" | 17 |
| 7 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 9 |
| 8 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 43 |
| 9 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 333 |
| 10 | click role=button[name="Conectar domínio"] | AC-ASE-15, AC-ASE-11 | ok | click role=button[name="Conectar domínio"] | 152 |
| 11 | expect | AC-ASE-15 | ok | "Domínio conectado" found 2× | 3 |
| 12 | expect | AC-ASE-15, AC-ASE-11 | ok | "a origem não foi registrada no Auth" found 1× | 2 |
| 13 | expect | AC-ASE-15 | ok | role=button[name="Registrar origem de novo"] is visible | 3 |
| 14 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 79 |
| 15 | expect | AC-ASE-11, AC-ASE-15 | ok | "Origem pendente" found 1× | 24 |
| 16 | screenshot |  | ok | screenshot qa3-auth-down-step-16-qa3-auth-down.png | 100 |

## Network: 74 requests, 17 failed

