# Browser walkthrough — qa2-member-role-too-low

- Verdict: **PASS** (8/8 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-member-role-too-low.json (sha256 5fc80bc82a73)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-member-role-too-low.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19231`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-10 | PASS | 1, 3, 5, 6 |  |
| AC-LPW-14 | PASS | 5 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "func@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303
- State change: eval → /login/ownership-rejection; eval → false
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 196 |
| 1 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "func@simulacao.test" | 52 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] | AC-LPW-10 | ok | click role=button[name="Entrar"] | 162 |
| 4 | wait |  | ok | waited 8000ms | 8008 |
| 5 | eval | AC-LPW-10, AC-LPW-14 | ok | eval → /login/ownership-rejection | 5 |
| 6 | eval | AC-LPW-10 | ok | eval → false | 1 |
| 7 | screenshot |  | ok | screenshot qa2-member-role-too-low-step-07-qa2-membro-sem-papel-recusado.png | 64 |

## Network: 19 requests, 1 failed

