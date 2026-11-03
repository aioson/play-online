# Browser walkthrough — qa-app-page-migrate

- Verdict: **PASS** (24/24 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-app-page-migrate.json (sha256 87954e5b988c)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-app-page-migrate.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1 |  |
| AC-BDA-11 | PASS | 2, 3, 4, 5, 7, 9, 10, 14, 16 |  |
| AC-BDA-15 | PASS | 17, 20, 21, 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="apply"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → false; eval → untouched; eval → clean; eval → password; eval → reveal; eval → clean
- Visible result: visible: css=[data-app-database-card][data-kind="play_server"]; visible: role=dialog; role=dialog contains "Aplicar migrations em db-probe?"; role=dialog contains "As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia se alguma migration for aplicada."; visible: role=dialog; css=[data-app-database-outcome="success"] contains "Nenhuma migration pendente"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 188 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 58 |
| 2 | click css=[data-app-database-action="apply"] | AC-BDA-11 | ok | click css=[data-app-database-action="apply"] | 68 |
| 3 | expect | AC-BDA-11 | ok | role=dialog is visible | 6 |
| 4 | expect role=dialog | AC-BDA-11 | ok | text of role=dialog (1): "Aplicar migrations em db-probe?As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia …" | 44 |
| 5 | expect role=dialog | AC-BDA-11 | ok | text of role=dialog (1): "Aplicar migrations em db-probe?As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia …" | 4 |
| 6 | wait |  | ok | waited 700ms | 709 |
| 7 | click xpath=//*[@data-app-database-dialog='apply']//button[normali… | AC-BDA-11 | ok | click xpath=//*[@data-app-database-dialog='apply']//button[normalize-space()='Cancelar'] | 41 |
| 8 | wait css=[data-app-database-dialog="apply"] |  | ok | css=[data-app-database-dialog="apply"] is hidden | 6 |
| 9 | eval | AC-BDA-11 | ok | eval → false | 3 |
| 10 | eval | AC-BDA-11 | ok | eval → untouched | 1 |
| 11 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 33 |
| 12 | expect |  | ok | role=dialog is visible | 3 |
| 13 | wait |  | ok | waited 700ms | 705 |
| 14 | click xpath=//button[@data-app-database-confirm='apply'] | AC-BDA-11 | ok | click xpath=//button[@data-app-database-confirm='apply'] | 1024 |
| 15 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 7 |
| 16 | expect css=[data-app-database-outcome="success"] | AC-BDA-11 | ok | text of css=[data-app-database-outcome="success"] (1): "Nenhuma migration pendente" | 5 |
| 17 | eval | AC-BDA-15 | ok | eval → clean | 2 |
| 18 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe/env | 146 |
| 19 | wait css=input[aria-label="Valor para DATABASE_URL"] |  | ok | css=input[aria-label="Valor para DATABASE_URL"] is attached | 45 |
| 20 | eval | AC-BDA-15 | ok | eval → password | 4 |
| 21 | eval | AC-BDA-15 | ok | eval → reveal | 2 |
| 22 | eval | AC-BDA-15 | ok | eval → clean | 2 |
| 23 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 180 |

## Network: 68 requests, 14 failed

