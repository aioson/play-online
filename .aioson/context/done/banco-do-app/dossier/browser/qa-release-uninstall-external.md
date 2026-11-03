# Browser walkthrough — qa-release-uninstall-external

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:28443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-release-uninstall-external.json (sha256 c265d8306101)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-release-uninstall-external.json --url=https://play.127-0-0-1.sslip.io:28443 --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1, 2, 3, 4 |  |
| AC-BDA-15 | PASS | 4 |  |
| AC-BDA-12 | PASS | 5, 6, 8, 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:28443/apps/db-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: POST https://play.127-0-0-1.sslip.io:28443/apps/db-probe → 303
- State change: eval → clean
- Visible result: visible: css=[data-app-database-card][data-kind="external"]; css=[data-app-database-card] contains "extdb"; css=[data-app-database-card] contains "em play-image-db"; css=[data-uninstall-database="external"] contains "O banco externo em play-image-db não será apagado; o Play só deixa de usá-lo."; hidden: css=a[href="/apps/db-probe"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/apps/db-probe | 271 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="external"] is visible | 60 |
| 2 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.BancoextdbMot…" | 40 |
| 3 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.BancoextdbMot…" | 6 |
| 4 | eval | AC-BDA-09, AC-BDA-15 | ok | eval → clean | 3 |
| 5 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 74 |
| 6 | expect css=[data-uninstall-database="external"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="external"] (1): "O banco externo em play-image-db não será apagado; o Play só deixa de usá-lo." | 6 |
| 7 | fill css=[data-uninstall-dialog] input |  | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 14 |
| 8 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 1134 |
| 9 | wait |  | ok | url is https://play.127-0-0-1.sslip.io:28443/apps | 0 |
| 10 | expect | AC-BDA-12 | ok | css=a[href="/apps/db-probe"] is not visible | 26 |

## Network: 33 requests, 8 failed

