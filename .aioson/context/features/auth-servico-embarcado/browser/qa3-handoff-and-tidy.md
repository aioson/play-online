# Browser walkthrough — qa3-handoff-and-tidy

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-and-tidy.json (sha256 039dfb865052)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-and-tidy.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 44 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-01 | PASS | 0, 1, 2 |  |
| AC-ASE-02 | PASS | 3, 5, 6 |  |
| AC-ASE-03 | PASS | 4 |  |
| AC-ASE-14 | PASS | 7 |  |
| AC-ASE-08 | PASS | 8, 10, 11 |  |
| AC-ASE-09 | PASS | 8, 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303
- State change: eval → false
- Visible result: visible: role=heading[name="Serviços"][level=1]; visible: role=heading[name="Auth"]; page shows "Ativo"; hidden: text=Sinais de atenção; page shows "1.0.0"; page shows "mysql"; hidden: text=qa8.127-0-0-1.sslip.io; url contains "/^https:\/\/auth\.127-0-0-1\.sslip\.io\/auth\/apps/"; page shows "flow-deck"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-ASE-01 | ok | navigated to https://play.127-0-0-1.sslip.io/services | 146 |
| 1 | expect | AC-ASE-01 | ok | role=heading[name="Serviços"][level=1] is visible | 42 |
| 2 | expect | AC-ASE-01 | ok | role=heading[name="Auth"] is visible | 7 |
| 3 | expect | AC-ASE-02 | ok | "Ativo" found 2× | 4 |
| 4 | expect | AC-ASE-03 | ok | text=Sinais de atenção is not visible | 3 |
| 5 | expect | AC-ASE-02 | ok | "1.0.0" found 2× | 3 |
| 6 | expect | AC-ASE-02 | ok | "mysql" found 2× | 2 |
| 7 | expect | AC-ASE-14 | ok | text=qa8.127-0-0-1.sslip.io is not visible | 4 |
| 8 | click role=button[name="Abrir gerenciador"] | AC-ASE-08, AC-ASE-09 | ok | click role=button[name="Abrir gerenciador"] | 147 |
| 9 | wait |  | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 10 | expect | AC-ASE-08 | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 11 | expect | AC-ASE-08 | ok | "flow-deck" found 1× | 35 |
| 12 | eval | AC-ASE-09 | ok | eval → false | 4 |
| 13 | snapshot |  | ok | aria snapshot: 46 lines (preview 40) | 13 |
| 14 | screenshot |  | ok | screenshot qa3-handoff-and-tidy-step-14-qa3-handoff.png | 80 |

## Network: 29 requests, 6 failed

