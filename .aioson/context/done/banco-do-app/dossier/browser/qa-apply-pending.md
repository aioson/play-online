# Browser walkthrough — qa-apply-pending

- Verdict: **PASS** (6/6 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-apply-pending.json (sha256 58edfe5ad137)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-apply-pending.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-11 | PASS | 3, 5 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="apply"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: (no post-action state check)
- Visible result: css=[data-app-database-outcome="success"] contains "1 migration aplicada"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 171 |
| 1 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 127 |
| 2 | wait |  | ok | waited 700ms | 707 |
| 3 | click xpath=//button[@data-app-database-confirm='apply'] | AC-BDA-11 | ok | click xpath=//button[@data-app-database-confirm='apply'] | 1459 |
| 4 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 7 |
| 5 | expect css=[data-app-database-outcome="success"] | AC-BDA-11 | ok | text of css=[data-app-database-outcome="success"] (1): "1 migration aplicada" | 42 |

## Network: 27 requests, 5 failed

