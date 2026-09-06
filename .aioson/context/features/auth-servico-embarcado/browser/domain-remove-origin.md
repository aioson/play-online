# Browser walkthrough — domain-remove-origin

- Verdict: **PASS** (20/20 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/domain-remove-origin.json (sha256 2f31af3f65e4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/domain-remove-origin.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (2 file(s), 70 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains/connect
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200; POST https://play.127-0-0-1.sslip.io/domains → 200
- State change: "qa4.127-0-0-1.sslip.io" found 2×; "Remover qa4.127-0-0-1.sslip.io?" found 1×; "passa a ser recusado" found 3×; "qa4.127-0-0-1.sslip.io" found 2×; text=qa4.127-0-0-1.sslip.io is not visible
- Visible result: enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; page shows "qa4.127-0-0-1.sslip.io"; page shows "Remover qa4.127-0-0-1.sslip.io?"; page shows "passa a ser recusado"; page shows "qa4.127-0-0-1.sslip.io"; hidden: text=qa4.127-0-0-1.sslip.io

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 161 |
| 1 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 65 |
| 2 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa4.127-0-0-1.sslip.io" | 17 |
| 3 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 5 |
| 4 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 57 |
| 5 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 332 |
| 6 | click role=button[name="Conectar domínio"] | AC-ASE-14 | ok | click role=button[name="Conectar domínio"] | 138 |
| 7 | expect | AC-ASE-14 | ok | "Domínio conectado" found 2× | 6 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains | 75 |
| 9 | expect | AC-ASE-14 | ok | "qa4.127-0-0-1.sslip.io" found 2× | 30 |
| 10 | click role=button[name="Remover o domínio qa4.127-0-0-1.sslip.io"] | AC-ASE-14 | ok | click role=button[name="Remover o domínio qa4.127-0-0-1.sslip.io"] | 53 |
| 11 | expect | AC-ASE-14 | ok | "Remover qa4.127-0-0-1.sslip.io?" found 1× | 3 |
| 12 | expect | AC-ASE-14 | ok | "passa a ser recusado" found 3× | 2 |
| 13 | click role=button[name="Cancelar"] | AC-ASE-14 | ok | click role=button[name="Cancelar"] | 50 |
| 14 | expect | AC-ASE-14 | ok | "qa4.127-0-0-1.sslip.io" found 2× | 1 |
| 15 | click role=button[name="Remover o domínio qa4.127-0-0-1.sslip.io"] | AC-ASE-14 | ok | click role=button[name="Remover o domínio qa4.127-0-0-1.sslip.io"] | 48 |
| 16 | click role=button[name="Remover domínio"] | AC-ASE-14 | ok | click role=button[name="Remover domínio"] | 135 |
| 17 | expect | AC-ASE-14 | ok | text=qa4.127-0-0-1.sslip.io is not visible | 3 |
| 18 | snapshot |  | ok | aria snapshot: 61 lines (preview 60) | 17 |
| 19 | screenshot |  | ok | screenshot domain-remove-origin-step-19-domain-remove-origin.png | 112 |

## Network: 51 requests, 10 failed

