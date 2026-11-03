# Browser walkthrough — app-page-database

- Verdict: **PASS** (38/38 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/app-page-database.json (sha256 6888a6c873d0)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/app-page-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 205 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 6, 7, 8, 25, 26, 27, 28, 29 |  |
| AC-BDA-10 | PASS | 9, 10, 12, 13, 15, 17, 20, 21, 22, 23, 25 |  |
| AC-BDA-15 | PASS | 28 |  |
| AC-BDA-11 | PASS | 31, 33, 34, 35, 36 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: css=[data-app-database-card][data-kind="none"] is visible; "Banco do app" found 2×; "Este app ainda não tem banco." found 1×; eval → 0; "Criar banco para db-probe?" found 1×; "Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia." found 1×; css=[data-app-database-card][data-kind="none"] is visible; css=[data-app-database-progress="create"] is visible; "Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…" found 1×; css=[data-app-database-card][data-kind="play_server"] is visible; "aioson_app_db_probe" found 2×; "servidor do Play" found 3×; eval → true; css=[data-app-database-action="create"] is not visible; "Aplicar migrations em db-probe?" found 1×; "não são desfeitas automaticamente" found 2×
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; page shows "Banco do app"; page shows "Este app ainda não tem banco."; page shows "Criar banco para db-probe?"; page shows "Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia."; visible: css=[data-app-database-card][data-kind="none"]; visible: css=[data-app-database-progress="create"]; page shows "Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…"; visible: css=[data-app-database-card][data-kind="play_server"]; page shows "aioson_app_db_probe"; page shows "servidor do Play"; hidden: css=[data-app-database-action="create"]; page shows "Aplicar migrations em db-probe?"; page shows "não são desfeitas automaticamente"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 100 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 55 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 13 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 44 |
| 4 | wait |  | ok | waited 8000ms | 8006 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 98 |
| 6 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="none"] is visible | 47 |
| 7 | expect | AC-BDA-09 | ok | "Banco do app" found 2× | 6 |
| 8 | expect | AC-BDA-09 | ok | "Este app ainda não tem banco." found 1× | 3 |
| 9 | eval | AC-BDA-10 | ok | eval → 0 | 4 |
| 10 | click css=[data-app-database-action="create"] | AC-BDA-10 | ok | click css=[data-app-database-action="create"] | 41 |
| 11 | wait |  | ok | waited 800ms | 812 |
| 12 | expect | AC-BDA-10 | ok | "Criar banco para db-probe?" found 1× | 3 |
| 13 | expect | AC-BDA-10 | ok | "Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia." found 1× | 2 |
| 14 | screenshot |  | ok | screenshot app-page-database-step-14-create-modal.png | 85 |
| 15 | click role=button[name="Cancelar"] | AC-BDA-10 | ok | click role=button[name="Cancelar"] | 33 |
| 16 | wait |  | ok | waited 800ms | 814 |
| 17 | expect | AC-BDA-10 | ok | css=[data-app-database-card][data-kind="none"] is visible | 2 |
| 18 | click css=[data-app-database-action="create"] |  | ok | click css=[data-app-database-action="create"] | 18 |
| 19 | wait |  | ok | waited 800ms | 810 |
| 20 | click xpath=//button[@data-app-database-confirm='create'] | AC-BDA-10 | ok | click xpath=//button[@data-app-database-confirm='create'] | 26 |
| 21 | expect | AC-BDA-10 | ok | css=[data-app-database-progress="create"] is visible | 3 |
| 22 | expect | AC-BDA-10 | ok | "Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…" found 1× | 4 |
| 23 | wait | AC-BDA-10 | ok | "Banco criado e migrations aplicadas" appeared | 1841 |
| 24 | wait |  | ok | waited 3000ms | 3013 |
| 25 | expect | AC-BDA-09, AC-BDA-10 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 4 |
| 26 | expect | AC-BDA-09 | ok | "aioson_app_db_probe" found 2× | 4 |
| 27 | expect | AC-BDA-09 | ok | "servidor do Play" found 3× | 3 |
| 28 | eval | AC-BDA-09, AC-BDA-15 | ok | eval → true | 2 |
| 29 | expect | AC-BDA-09 | ok | css=[data-app-database-action="create"] is not visible | 2 |
| 30 | screenshot |  | ok | screenshot app-page-database-step-30-created.png | 85 |
| 31 | click css=[data-app-database-action="apply"] | AC-BDA-11 | ok | click css=[data-app-database-action="apply"] | 35 |
| 32 | wait |  | ok | waited 800ms | 809 |
| 33 | expect | AC-BDA-11 | ok | "Aplicar migrations em db-probe?" found 1× | 3 |
| 34 | expect | AC-BDA-11 | ok | "não são desfeitas automaticamente" found 2× | 3 |
| 35 | click xpath=//button[@data-app-database-confirm='apply'] | AC-BDA-11 | ok | click xpath=//button[@data-app-database-confirm='apply'] | 891 |
| 36 | wait | AC-BDA-11 | ok | "Nenhuma migration pendente" appeared | 6 |
| 37 | screenshot |  | ok | screenshot app-page-database-step-37-applied.png | 94 |

## Network: 60 requests, 16 failed

