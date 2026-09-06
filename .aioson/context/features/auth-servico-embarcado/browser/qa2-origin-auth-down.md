# Browser walkthrough — qa2-origin-auth-down

- Verdict: **PASS** (12/12 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-auth-down.json (sha256 a89f4538f49c)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-auth-down.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (6 file(s), 168 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-15 | PASS | 6, 7, 8, 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains/connect
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200
- State change: (no post-action state check)
- Visible result: enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; page shows "a origem não foi registrada no Auth"; visible: role=button[name="Registrar origem de novo"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 175 |
| 1 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 55 |
| 2 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa3.127-0-0-1.sslip.io" | 17 |
| 3 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 7 |
| 4 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 54 |
| 5 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 114 |
| 6 | click role=button[name="Conectar domínio"] | AC-ASE-15 | ok | click role=button[name="Conectar domínio"] | 136 |
| 7 | expect | AC-ASE-15 | ok | "Domínio conectado" found 2× | 4 |
| 8 | expect | AC-ASE-15 | ok | "a origem não foi registrada no Auth" found 1× | 2 |
| 9 | expect | AC-ASE-15 | ok | role=button[name="Registrar origem de novo"] is visible | 2 |
| 10 | snapshot |  | ok | aria snapshot: 81 lines (preview 60) | 15 |
| 11 | screenshot |  | ok | screenshot qa2-origin-auth-down-step-11-qa2-origin-auth-down.png | 122 |

## Network: 26 requests, 6 failed

