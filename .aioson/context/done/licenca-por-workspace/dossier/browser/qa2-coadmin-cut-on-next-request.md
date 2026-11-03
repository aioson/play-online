# Browser walkthrough — qa2-coadmin-cut-on-next-request

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-coadmin-cut-on-next-request.json (sha256 0dcd2efaab86)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-coadmin-cut-on-next-request.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19231`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-14 | PASS | 0, 2, 4, 6, 7 |  |
| AC-LPW-10 | PASS | 9, 11, 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "admin@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303
- State change: eval → false
- Visible result: url contains "/login"; url contains "/login"; url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-LPW-14 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 178 |
| 1 | wait |  | ok | waited 4000ms | 4003 |
| 2 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/login | 1 |
| 3 | screenshot |  | ok | screenshot qa2-coadmin-cut-on-next-request-step-03-qa2-coadministrador-cortado.png | 99 |
| 4 | goto | AC-LPW-14 | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 145 |
| 5 | wait |  | ok | waited 3000ms | 3007 |
| 6 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 7 | eval | AC-LPW-14 | ok | eval → false | 7 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 68 |
| 9 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "admin@simulacao.test" | 51 |
| 10 | fill label=Password |  | ok | filled label=Password with (masked) | 13 |
| 11 | click role=button[name="Entrar"] | AC-LPW-10 | ok | click role=button[name="Entrar"] | 166 |
| 12 | wait |  | ok | waited 8000ms | 8011 |
| 13 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |

## Network: 66 requests, 8 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials
- step 4: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

