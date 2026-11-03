# Browser walkthrough — qa2-stranger-refused-before-session

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-stranger-refused-before-session.json (sha256 c4eacb1b3768)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-stranger-refused-before-session.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19231`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-10 | PASS | 2, 5, 6, 8, 10, 11, 13, 15, 16 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Sair"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303
- State change: eval → /login/ownership-rejection; eval → true; eval → false
- Visible result: url contains "/apps"; url contains "/login"; page shows "Este Play Online já tem dono"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 212 |
| 1 | wait |  | ok | waited 2500ms | 2504 |
| 2 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 3 | click role=button[name="Sair"] |  | ok | click role=button[name="Sair"] | 69 |
| 4 | wait |  | ok | waited 4000ms | 4012 |
| 5 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 6 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "estranho@simulacao.test" | 13 |
| 7 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 8 | click role=button[name="Entrar"] | AC-LPW-10 | ok | click role=button[name="Entrar"] | 150 |
| 9 | wait |  | ok | waited 8000ms | 8005 |
| 10 | eval | AC-LPW-10 | ok | eval → /login/ownership-rejection | 5 |
| 11 | expect | AC-LPW-10 | ok | "Este Play Online já tem dono" found 1× | 3 |
| 12 | screenshot |  | ok | screenshot qa2-stranger-refused-before-session-step-12-qa2-estranho-recusado.png | 63 |
| 13 | goto | AC-LPW-10 | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 104 |
| 14 | wait |  | ok | waited 3000ms | 3001 |
| 15 | eval | AC-LPW-10 | ok | eval → true | 5 |
| 16 | eval | AC-LPW-10 | ok | eval → false | 1 |

## Network: 47 requests, 6 failed

## Warnings

- step 13: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

