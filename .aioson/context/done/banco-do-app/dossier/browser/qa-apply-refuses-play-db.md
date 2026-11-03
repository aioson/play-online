# Browser walkthrough — qa-apply-refuses-play-db

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-apply-refuses-play-db.json (sha256 085242af7e48)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-apply-refuses-play-db.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-08 | PASS | 3, 5 |  |
| AC-BDA-15 | PASS | 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="apply"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → clean
- Visible result: css=[data-app-database-outcome="error"] contains "O DATABASE_URL deste app aponta para o banco do próprio Play. As migrations não foram aplicadas."

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 175 |
| 1 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 124 |
| 2 | wait |  | ok | waited 700ms | 711 |
| 3 | click xpath=//button[@data-app-database-confirm='apply'] | AC-BDA-08 | ok | click xpath=//button[@data-app-database-confirm='apply'] | 139 |
| 4 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 5 |
| 5 | expect css=[data-app-database-outcome="error"] | AC-BDA-08 | ok | text of css=[data-app-database-outcome="error"] (1): "O DATABASE_URL deste app aponta para o banco do próprio Play. As migrations não foram aplicadas." | 26 |
| 6 | eval | AC-BDA-15 | ok | eval → clean | 1 |

## Network: 26 requests, 5 failed

