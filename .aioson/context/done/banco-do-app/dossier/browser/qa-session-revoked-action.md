# Browser walkthrough — qa-session-revoked-action

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-session-revoked-action.json (sha256 c202c36105ff)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-session-revoked-action.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 9 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-17 | PASS | 5, 6, 8 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="apply"]
- Real boundary: (no boundary step proven)
- State change: (no post-action state check)
- Visible result: visible: css=[data-app-database-card][data-kind="play_server"]; visible: role=button[name="Entrar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 187 |
| 1 | expect |  | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 58 |
| 2 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 88 |
| 3 | wait |  | ok | waited 30000ms | 30004 |
| 4 | wait |  | ok | waited 25000ms | 25011 |
| 5 | wait | AC-BDA-17 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 6 | expect | AC-BDA-17 | ok | role=button[name="Entrar"] is visible | 7 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 86 |
| 8 | wait | AC-BDA-17 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |

## Network: 50 requests, 7 failed

## Warnings

- step 7: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

