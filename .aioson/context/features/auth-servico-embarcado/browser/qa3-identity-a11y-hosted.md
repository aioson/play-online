# Browser walkthrough — qa3-identity-a11y-hosted

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-identity-a11y-hosted.json (sha256 fdcfc476cbe0)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-identity-a11y-hosted.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-28 | PASS | 0, 1, 2, 3, 5, 8, 9, 10, 12 |  |

## Production-path smoke (derived)

- Entry: https://auth.127-0-0-1.sslip.io/auth/cmtot35ko0002hoitc7n7cuic
- Trigger: pressed Tab
- Real boundary: (no boundary step proven)
- State change: eval → {"absent":[]}; eval → {"blocked":0,"guards_at_least_10":true,"rules_at_least_10":true}; eval → {"reached":"BUTTON","ring":true,"color":"rgb(232, 186, 82)"}; eval → {"reached":"INPUT","ring":true}; eval → moving; eval → {"reached":"BUTTON","ring":true}
- Visible result: visible: role=heading[name="Entrar"][level=1]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-ASE-28 | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/cmtot35ko0002hoitc7n7cuic | 40 |
| 1 | expect | AC-ASE-28 | ok | role=heading[name="Entrar"][level=1] is visible | 40 |
| 2 | eval | AC-ASE-28 | ok | eval → {"absent":[]} | 16 |
| 3 | eval | AC-ASE-28 | ok | eval → {"blocked":0,"guards_at_least_10":true,"rules_at_least_10":true} | 3 |
| 4 | press |  | ok | pressed Tab | 4 |
| 5 | eval | AC-ASE-28 | ok | eval → {"reached":"BUTTON","ring":true,"color":"rgb(232, 186, 82)"} | 1 |
| 6 | press |  | ok | pressed Tab | 2 |
| 7 | press |  | ok | pressed Tab | 2 |
| 8 | eval | AC-ASE-28 | ok | eval → {"reached":"INPUT","ring":true} | 1 |
| 9 | eval | AC-ASE-28 | ok | eval → moving | 1 |
| 10 | goto | AC-ASE-28 | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/cmtot35ko0002hoitc7n7cuic/account | 40 |
| 11 | press |  | ok | pressed Tab | 12 |
| 12 | eval | AC-ASE-28 | ok | eval → {"reached":"BUTTON","ring":true} | 7 |
| 13 | screenshot |  | ok | screenshot qa3-identity-a11y-hosted-step-13-qa3-hosted-identity.png | 112 |

