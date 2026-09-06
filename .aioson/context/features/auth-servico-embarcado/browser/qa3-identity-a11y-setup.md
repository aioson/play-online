# Browser walkthrough — qa3-identity-a11y-setup

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-identity-a11y-setup.json (sha256 cee9614b0971)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-identity-a11y-setup.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-28 | PASS | 0, 1, 2, 3, 4, 6, 10, 11 |  |
| AC-ASE-05 | PASS | 0, 2 |  |

## Production-path smoke (derived)

- Entry: https://auth.127-0-0-1.sslip.io/setup
- Trigger: pressed Tab
- Real boundary: (no boundary step proven)
- State change: eval → {"absent":[]}; eval → {"blocked":0,"guards_at_least_10":true,"rules_at_least_10":true}; eval → {"reached":"INPUT","ring":true,"color":"rgb(232, 186, 82)"}; eval → {"reached":"INPUT","ring":true}; eval → moving
- Visible result: visible: role=heading[name="Crie a conta do dono"][level=1]; page shows "Cole o token que o instalador mostrou uma única vez"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-ASE-28, AC-ASE-05 | ok | navigated to https://auth.127-0-0-1.sslip.io/setup | 41 |
| 1 | expect | AC-ASE-28 | ok | role=heading[name="Crie a conta do dono"][level=1] is visible | 39 |
| 2 | expect | AC-ASE-28, AC-ASE-05 | ok | "Cole o token que o instalador mostrou uma única vez" found 1× | 6 |
| 3 | eval | AC-ASE-28 | ok | eval → {"absent":[]} | 13 |
| 4 | eval | AC-ASE-28 | ok | eval → {"blocked":0,"guards_at_least_10":true,"rules_at_least_10":true} | 1 |
| 5 | press |  | ok | pressed Tab | 5 |
| 6 | eval | AC-ASE-28 | ok | eval → {"reached":"INPUT","ring":true,"color":"rgb(232, 186, 82)"} | 1 |
| 7 | press |  | ok | pressed Tab | 3 |
| 8 | press |  | ok | pressed Tab | 2 |
| 9 | press |  | ok | pressed Tab | 5 |
| 10 | eval | AC-ASE-28 | ok | eval → {"reached":"INPUT","ring":true} | 1 |
| 11 | eval | AC-ASE-28 | ok | eval → moving | 1 |
| 12 | screenshot |  | ok | screenshot qa3-identity-a11y-setup-step-12-qa3-setup-identity.png | 105 |

