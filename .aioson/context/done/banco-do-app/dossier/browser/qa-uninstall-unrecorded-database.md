# Browser walkthrough — qa-uninstall-unrecorded-database

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-uninstall-unrecorded-database.json (sha256 609e56fa15e1)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-uninstall-unrecorded-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1, 2 |  |
| AC-BDA-12 | PASS | 3, 4, 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 303
- State change: (no post-action state check)
- Visible result: visible: css=[data-app-database-card][data-kind="external"]; css=[data-app-database-card] contains "conexão que o Play não criou, em 127.0.0.1"; css=[data-uninstall-database="external"] contains "O banco externo em 127.0.0.1 não será apagado; o Play só deixa de usá-lo."; hidden: css=a[href="/apps/db-probe"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 177 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="external"] is visible | 59 |
| 2 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…" | 39 |
| 3 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 68 |
| 4 | expect css=[data-uninstall-database="external"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="external"] (1): "O banco externo em 127.0.0.1 não será apagado; o Play só deixa de usá-lo." | 7 |
| 5 | fill css=[data-uninstall-dialog] input |  | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 17 |
| 6 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 360 |
| 7 | wait |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 8 | expect |  | ok | css=a[href="/apps/db-probe"] is not visible | 28 |

## Network: 35 requests, 11 failed

