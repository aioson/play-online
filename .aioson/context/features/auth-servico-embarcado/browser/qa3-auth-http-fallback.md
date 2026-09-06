# Browser walkthrough — qa3-auth-http-fallback

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-auth-http-fallback.json (sha256 f90d7e676a80)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-auth-http-fallback.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-30 | PASS | 1, 2, 3, 11, 12, 13, 15 |  |
| AC-ASE-08 | PASS | 3 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200
- State change: role=button[name="Abrir gerenciador"] is disabled
- Visible result: page shows "está sem HTTPS"; visible: role=button[name="Tentar agora"]; disabled: role=button[name="Abrir gerenciador"]; enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; hidden: text=origem não registrada no Auth; disabled: role=button[name="Abrir gerenciador"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 146 |
| 1 | expect | AC-ASE-30 | ok | "está sem HTTPS" found 1× | 50 |
| 2 | expect | AC-ASE-30 | ok | role=button[name="Tentar agora"] is visible | 7 |
| 3 | expect | AC-ASE-30, AC-ASE-08 | ok | role=button[name="Abrir gerenciador"] is disabled | 5 |
| 4 | snapshot |  | ok | aria snapshot: 55 lines (preview 40) | 18 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 80 |
| 6 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 42 |
| 7 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa8.127-0-0-1.sslip.io" | 15 |
| 8 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 9 |
| 9 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 42 |
| 10 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 332 |
| 11 | click role=button[name="Conectar domínio"] | AC-ASE-30 | ok | click role=button[name="Conectar domínio"] | 245 |
| 12 | expect | AC-ASE-30 | ok | "Domínio conectado" found 2× | 3 |
| 13 | expect | AC-ASE-30 | ok | text=origem não registrada no Auth is not visible | 1 |
| 14 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 60 |
| 15 | expect | AC-ASE-30 | ok | role=button[name="Abrir gerenciador"] is disabled | 28 |
| 16 | screenshot |  | ok | screenshot qa3-auth-http-fallback-step-16-qa3-auth-http-fallback.png | 85 |

## Network: 72 requests, 14 failed

