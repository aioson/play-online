# Browser walkthrough — uninstall-repository-database

- Verdict: **PASS** (20/20 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/uninstall-repository-database.json (sha256 2e22a59d5706)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/uninstall-repository-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 74 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 6, 7, 8, 9 |  |
| AC-BDA-12 | PASS | 10, 12, 13, 15, 16, 18, 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-app-database-card][data-kind="play_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…"; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…"; eval → false; eval → true; text of css=[data-uninstall-database="play_server"] (1): "O banco app_db_probe será apagado do servidor do Play, com todos os dados."; eval → /apps; eval → 0
- Visible result: visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "app_db_probe"; css=[data-app-database-card] contains "servidor do Play"; css=[data-uninstall-database="play_server"] contains "O banco app_db_probe será apagado do servidor do Play, com todos os dados."

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 154 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 52 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 41 |
| 4 | wait |  | ok | waited 8000ms | 8010 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 117 |
| 6 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 61 |
| 7 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…" | 35 |
| 8 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…" | 4 |
| 9 | eval | AC-BDA-09 | ok | eval → false | 5 |
| 10 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 43 |
| 11 | wait |  | ok | waited 800ms | 809 |
| 12 | eval | AC-BDA-12 | ok | eval → true | 2 |
| 13 | expect css=[data-uninstall-database="play_server"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="play_server"] (1): "O banco app_db_probe será apagado do servidor do Play, com todos os dados." | 4 |
| 14 | screenshot |  | ok | screenshot uninstall-repository-database-step-14-repository-uninstall-modal.png | 88 |
| 15 | fill css=[data-uninstall-dialog] input | AC-BDA-12 | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 10 |
| 16 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 40 |
| 17 | wait |  | ok | waited 15000ms | 15002 |
| 18 | eval | AC-BDA-12 | ok | eval → /apps | 2 |
| 19 | eval | AC-BDA-12 | ok | eval → 0 | 1 |

## Network: 67 requests, 26 failed

