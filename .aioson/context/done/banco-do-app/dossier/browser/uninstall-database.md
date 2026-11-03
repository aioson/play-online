# Browser walkthrough — uninstall-database

- Verdict: **PASS** (27/27 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/uninstall-database.json (sha256 7d653f105253)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/uninstall-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 123 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-12 | PASS | 6, 7, 9, 10, 11, 12, 14, 16, 17, 20, 21, 22, 24, 25 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-app-database-card][data-kind="play_server"] is visible; eval → true; "Desinstalar db-probe" found 1×; "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados." found 1×; eval → true; eval → false; css=[data-app-database-card][data-kind="play_server"] is visible; eval → false; eval → /apps; eval → 0
- Visible result: visible: css=[data-app-database-card][data-kind="play_server"]; page shows "Desinstalar db-probe"; page shows "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados."; visible: css=[data-app-database-card][data-kind="play_server"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 88 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 47 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 64 |
| 4 | wait |  | ok | waited 8000ms | 8012 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 121 |
| 6 | expect | AC-BDA-12 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 46 |
| 7 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 53 |
| 8 | wait |  | ok | waited 800ms | 810 |
| 9 | eval | AC-BDA-12 | ok | eval → true | 4 |
| 10 | expect | AC-BDA-12 | ok | "Desinstalar db-probe" found 1× | 3 |
| 11 | expect | AC-BDA-12 | ok | "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados." found 1× | 3 |
| 12 | eval | AC-BDA-12 | ok | eval → true | 1 |
| 13 | screenshot |  | ok | screenshot uninstall-database-step-13-uninstall-modal.png | 95 |
| 14 | click role=button[name="Cancelar"] | AC-BDA-12 | ok | click role=button[name="Cancelar"] | 32 |
| 15 | wait |  | ok | waited 800ms | 804 |
| 16 | eval | AC-BDA-12 | ok | eval → false | 2 |
| 17 | expect | AC-BDA-12 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 2 |
| 18 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 26 |
| 19 | wait |  | ok | waited 800ms | 810 |
| 20 | fill css=[data-uninstall-dialog] input | AC-BDA-12 | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 8 |
| 21 | eval | AC-BDA-12 | ok | eval → false | 1 |
| 22 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 47 |
| 23 | wait |  | ok | waited 15000ms | 15014 |
| 24 | eval | AC-BDA-12 | ok | eval → /apps | 2 |
| 25 | eval | AC-BDA-12 | ok | eval → 0 | 1 |
| 26 | screenshot |  | ok | screenshot uninstall-database-step-26-uninstalled.png | 78 |

## Network: 67 requests, 23 failed

