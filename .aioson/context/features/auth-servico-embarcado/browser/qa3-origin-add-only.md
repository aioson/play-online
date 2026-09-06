# Browser walkthrough — qa3-origin-add-only

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-origin-add-only.json (sha256 cf7e0eb270e1)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-origin-add-only.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 6, 7, 8, 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains/connect
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200
- State change: role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"] is visible
- Visible result: enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; hidden: text=origem não registrada no Auth; visible: role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 220 |
| 1 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 68 |
| 2 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa6.127-0-0-1.sslip.io" | 19 |
| 3 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 13 |
| 4 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 63 |
| 5 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 342 |
| 6 | click role=button[name="Conectar domínio"] | AC-ASE-14 | ok | click role=button[name="Conectar domínio"] | 152 |
| 7 | expect | AC-ASE-14 | ok | "Domínio conectado" found 2× | 6 |
| 8 | expect | AC-ASE-14 | ok | text=origem não registrada no Auth is not visible | 3 |
| 9 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains | 78 |
| 10 | expect | AC-ASE-14 | ok | role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"] is visible | 35 |

## Network: 49 requests, 5 failed

