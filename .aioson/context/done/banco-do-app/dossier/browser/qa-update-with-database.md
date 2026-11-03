# Browser walkthrough — qa-update-with-database

- Verdict: **PASS** (18/18 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-update-with-database.json (sha256 fc54f50b459d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-update-with-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-14 | PASS | 1, 2, 3, 4, 5, 7, 8, 10, 11, 13, 14, 15, 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-update-open="update"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200; POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: "Você está na versão publicada (v0.2.0)." found 1×; css=[data-app-database-card][data-kind="play_server"] is visible; "database":"ok" found 1×; eval → has-done; "qa-update" found 1×
- Visible result: page shows "Instalada v0.1.0 · publicada v0.2.0."; page shows "Atualizar db-probe para v0.2.0?"; page shows "Você está na versão publicada (v0.2.0)."; visible: css=[data-app-database-card][data-kind="play_server"]; page shows "database":"ok"; page shows "qa-update"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 173 |
| 1 | expect | AC-BDA-14 | ok | "Instalada v0.1.0 · publicada v0.2.0." found 1× | 53 |
| 2 | click css=[data-update-open="update"] | AC-BDA-14 | ok | click css=[data-update-open="update"] | 61 |
| 3 | expect | AC-BDA-14 | ok | "Atualizar db-probe para v0.2.0?" found 1× | 3 |
| 4 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 4064 |
| 5 | wait | AC-BDA-14 | ok | "Atualizado para v0.2.0." appeared | 6 |
| 6 | reload |  | ok | reloaded | 99 |
| 7 | expect | AC-BDA-14 | ok | "Você está na versão publicada (v0.2.0)." found 1× | 43 |
| 8 | expect | AC-BDA-14 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 3 |
| 9 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 226 |
| 10 | expect | AC-BDA-14 | ok | "database":"ok" found 1× | 32 |
| 11 | eval | AC-BDA-14 | ok | eval → has-done | 18 |
| 12 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 86 |
| 13 | click css=[data-update-open="reinstall"] | AC-BDA-14 | ok | click css=[data-update-open="reinstall"] | 86 |
| 14 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 4078 |
| 15 | wait | AC-BDA-14 | ok | "Atualizado para v0.2.0." appeared | 9 |
| 16 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/notes | 52 |
| 17 | expect | AC-BDA-14 | ok | "qa-update" found 1× | 28 |

## Network: 80 requests, 13 failed

