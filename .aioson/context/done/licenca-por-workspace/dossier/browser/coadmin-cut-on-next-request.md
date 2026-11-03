# Browser walkthrough — coadmin-cut-on-next-request

- Verdict: **PASS** (8/8 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/coadmin-cut-on-next-request.json (sha256 d0d365004896)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/coadmin-cut-on-next-request.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19223`
- Artifacts: the folder holds this run only (1 file(s), 9 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-14 | PASS | 0, 2, 4, 6, 7 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/login; url is https://play.127-0-0-1.sslip.io/login; eval → false
- Visible result: url contains "/login"; url contains "/login"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-LPW-14 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 196 |
| 1 | wait |  | ok | waited 4000ms | 4012 |
| 2 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/login | 1 |
| 3 | screenshot |  | ok | screenshot coadmin-cut-on-next-request-step-03-coadministrador-cortado.png | 85 |
| 4 | goto | AC-LPW-14 | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 95 |
| 5 | wait |  | ok | waited 3000ms | 3013 |
| 6 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 7 | eval | AC-LPW-14 | ok | eval → false | 5 |

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials
- step 4: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

