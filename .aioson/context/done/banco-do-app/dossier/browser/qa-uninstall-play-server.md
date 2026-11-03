# Browser walkthrough — qa-uninstall-play-server

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-uninstall-play-server.json (sha256 db930846c45a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-uninstall-play-server.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-12 | PASS | 1, 2, 3, 4, 5, 8, 10, 11, 12, 14 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 303
- State change: eval → true; css=[data-app-database-card][data-kind="play_server"] is visible; css=[data-uninstall-confirm] is enabled; css=a[href="/apps/db-probe"] is not visible
- Visible result: css=[data-uninstall-database="play_server"] contains "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados."; disabled: css=[data-uninstall-confirm]; visible: css=[data-app-database-card][data-kind="play_server"]; enabled: css=[data-uninstall-confirm]; hidden: css=a[href="/apps/db-probe"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 182 |
| 1 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 130 |
| 2 | eval | AC-BDA-12 | ok | eval → true | 5 |
| 3 | expect css=[data-uninstall-database="play_server"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="play_server"] (1): "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados." | 23 |
| 4 | expect | AC-BDA-12 | ok | css=[data-uninstall-confirm] is disabled | 4 |
| 5 | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()=… | AC-BDA-12 | ok | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()='Cancelar'] | 56 |
| 6 | wait css=[data-uninstall-dialog] |  | ok | css=[data-uninstall-dialog] is hidden | 6 |
| 7 | reload |  | ok | reloaded | 96 |
| 8 | expect | AC-BDA-12 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 38 |
| 9 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 52 |
| 10 | fill css=[data-uninstall-dialog] input | AC-BDA-12 | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 13 |
| 11 | expect | AC-BDA-12 | ok | css=[data-uninstall-confirm] is enabled | 2 |
| 12 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 373 |
| 13 | wait |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 14 | expect | AC-BDA-12 | ok | css=a[href="/apps/db-probe"] is not visible | 27 |

## Network: 52 requests, 4 failed

