# Browser walkthrough — qa-apply-failure

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-apply-failure.json (sha256 e0b9858d43b7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-apply-failure.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-11 | PASS | 3, 5, 6 |  |
| AC-BDA-15 | PASS | 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="apply"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → clean
- Visible result: css=[data-app-database-outcome="error"] contains "A migration 20260911000003_broken falhou."

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 214 |
| 1 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 139 |
| 2 | wait |  | ok | waited 700ms | 717 |
| 3 | click xpath=//button[@data-app-database-confirm='apply'] | AC-BDA-11 | ok | click xpath=//button[@data-app-database-confirm='apply'] | 921 |
| 4 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 6 |
| 5 | expect css=[data-app-database-outcome="error"] | AC-BDA-11 | ok | text of css=[data-app-database-outcome="error"] (1): "A migration 20260911000003_broken falhou. prisma migrate deploy failed (exit=1) at 20260911000003_broken: Error: P3018  …" | 25 |
| 6 | eval | AC-BDA-11, AC-BDA-15 | ok | eval → clean | 2 |

## Network: 26 requests, 4 failed

