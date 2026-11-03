# Browser walkthrough — uninstall-external-kept

- Verdict: **PASS** (16/16 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/uninstall-external-kept.json (sha256 fc4a33b01732)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/uninstall-external-kept.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 6, 7 |  |
| AC-BDA-12 | PASS | 8, 10, 11, 12, 14, 15 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-app-database-card][data-kind="external"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…"; text of css=[data-uninstall-database="external"] (1): "O banco externo em 127.0.0.1 não será apagado; o Play só deixa de usá-lo."; eval → /apps; eval → 0
- Visible result: visible: css=[data-app-database-card][data-kind="external"]; css=[data-app-database-card] contains "conexão que o Play não criou, em 127.0.0.1"; css=[data-uninstall-database="external"] contains "O banco externo em 127.0.0.1 não será apagado; o Play só deixa de usá-lo."

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 113 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 53 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 52 |
| 4 | wait |  | ok | waited 8000ms | 8016 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 473 |
| 6 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="external"] is visible | 51 |
| 7 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_db_p…" | 30 |
| 8 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 40 |
| 9 | wait |  | ok | waited 800ms | 800 |
| 10 | expect css=[data-uninstall-database="external"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="external"] (1): "O banco externo em 127.0.0.1 não será apagado; o Play só deixa de usá-lo." | 4 |
| 11 | fill css=[data-uninstall-dialog] input | AC-BDA-12 | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 9 |
| 12 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 38 |
| 13 | wait |  | ok | waited 15000ms | 15001 |
| 14 | eval | AC-BDA-12 | ok | eval → /apps | 2 |
| 15 | eval | AC-BDA-12 | ok | eval → 0 | 1 |

## Network: 67 requests, 18 failed

