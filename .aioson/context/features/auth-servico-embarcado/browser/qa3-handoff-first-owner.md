# Browser walkthrough — qa3-handoff-first-owner

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-first-owner.json (sha256 7da5c66473e9)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-first-owner.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-05 | PASS | 1 |  |
| AC-ASE-06 | PASS | 1, 2, 4, 9 |  |
| AC-ASE-08 | PASS | 2, 4, 5 |  |
| AC-ASE-28 | PASS | 6, 8 |  |
| AC-ASE-09 | PASS | 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303
- State change: eval → {"absent":[]}; eval → {"reached":"A","ring":true}; eval → false
- Visible result: page shows "Aguardando setup"; url contains "/^https:\/\/auth\.127-0-0-1\.sslip\.io\/auth\/apps/"; page shows "flow-deck"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 155 |
| 1 | expect | AC-ASE-05, AC-ASE-06 | ok | "Aguardando setup" found 1× | 39 |
| 2 | click role=button[name="Abrir gerenciador"] | AC-ASE-06, AC-ASE-08 | ok | click role=button[name="Abrir gerenciador"] | 147 |
| 3 | wait |  | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 107 |
| 4 | expect | AC-ASE-06, AC-ASE-08 | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 5 | expect | AC-ASE-08 | ok | "flow-deck" found 1× | 23 |
| 6 | eval | AC-ASE-28 | ok | eval → {"absent":[]} | 10 |
| 7 | press |  | ok | pressed Tab | 11 |
| 8 | eval | AC-ASE-28 | ok | eval → {"reached":"A","ring":true} | 2 |
| 9 | eval | AC-ASE-06, AC-ASE-09 | ok | eval → false | 3 |
| 10 | screenshot |  | ok | screenshot qa3-handoff-first-owner-step-10-qa3-handoff-first-owner.png | 80 |

## Network: 29 requests, 6 failed

