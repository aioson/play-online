# Browser walkthrough — external-connection

- Verdict: **PASS** (47/47 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:28443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/external-connection.json (sha256 2015bcf34ebf)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/external-connection.json --url=https://play.127-0-0-1.sslip.io:28443 --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 231 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-05 | PASS | 13, 14, 15 |  |
| AC-BDA-06 | PASS | 16, 19, 20, 21, 22, 25, 28, 31, 32, 34, 38, 39 |  |
| AC-BDA-15 | PASS | 39, 44 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:28443/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io:28443/install/wizard → 200; POST https://play.127-0-0-1.sslip.io:28443/install/wizard → 200
- State change: css=[data-catalog-slug="db-probe"] button is visible; css=[data-step="database"][data-database-plan="external"] is visible; "Este Play não tem permissão para criar bancos no servidor." found 1×; css=[data-database-summary="play_server"] is not visible; eval → true; "Formato inválido. Use mysql://usuário:senha@host:porta/banco" found 1×; eval → true; eval → true; "em play-image-db" found 1×; css=[data-step="auth-binding"] is visible; "conexão externa em play-image-db" found 1×; eval → true; "Usando o banco externo extdb em play-image-db" found 1×; eval → true
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; visible: css=[data-step="database"][data-database-plan="external"]; page shows "Este Play não tem permissão para criar bancos no servidor."; hidden: css=[data-database-summary="play_server"]; page shows "Formato inválido. Use mysql://usuário:senha@host:porta/banco"; page shows "em play-image-db"; visible: css=[data-step="auth-binding"]; page shows "conexão externa em play-image-db"; page shows "Usando o banco externo extdb em play-image-db"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/login | 371 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 47 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 9 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 61 |
| 4 | wait |  | ok | waited 8000ms | 8003 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/install | 120 |
| 6 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 30 |
| 7 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 34 |
| 8 | wait |  | ok | waited 3000ms | 3009 |
| 9 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 10 |
| 10 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 46 |
| 11 | wait |  | ok | "DB_PROBE_TITLE" appeared | 197 |
| 12 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 36 |
| 13 | expect | AC-BDA-05 | ok | css=[data-step="database"][data-database-plan="external"] is visible | 120 |
| 14 | expect | AC-BDA-05 | ok | "Este Play não tem permissão para criar bancos no servidor." found 1× | 2 |
| 15 | expect | AC-BDA-05 | ok | css=[data-database-summary="play_server"] is not visible | 2 |
| 16 | eval | AC-BDA-06 | ok | eval → true | 5 |
| 17 | screenshot |  | ok | screenshot external-connection-step-17-external-reason.png | 106 |
| 18 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with "mysql//quebrado" | 11 |
| 19 | click role=button[name="Testar conexão"] | AC-BDA-06 | ok | click role=button[name="Testar conexão"] | 44 |
| 20 | expect | AC-BDA-06 | ok | "Formato inválido. Use mysql://usuário:senha@host:porta/banco" found 1× | 3 |
| 21 | eval | AC-BDA-06 | ok | eval → true | 1 |
| 22 | eval | AC-BDA-06 | ok | eval → true | 2 |
| 23 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 10 |
| 24 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 163 |
| 25 | wait | AC-BDA-06 | ok | "O servidor recusou o usuário ou a senha." appeared | 4 |
| 26 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 6 |
| 27 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 37 |
| 28 | wait | AC-BDA-06 | ok | "Esse banco não existe no servidor, ou o usuário não tem acesso a ele." appeared | 81 |
| 29 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 6 |
| 30 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 45 |
| 31 | wait | AC-BDA-06 | ok | "Conectado: MariaDB" appeared | 90 |
| 32 | expect | AC-BDA-06 | ok | "em play-image-db" found 1× | 2 |
| 33 | screenshot |  | ok | screenshot external-connection-step-33-external-tested.png | 292 |
| 34 | click role=button[name="Continuar"] | AC-BDA-06 | ok | click role=button[name="Continuar"] | 36 |
| 35 | expect |  | ok | css=[data-step="auth-binding"] is visible | 118 |
| 36 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 372 |
| 37 | wait |  | ok | waited 4000ms | 4005 |
| 38 | expect | AC-BDA-06 | ok | "conexão externa em play-image-db" found 1× | 3 |
| 39 | eval | AC-BDA-06, AC-BDA-15 | ok | eval → true | 1 |
| 40 | screenshot |  | ok | screenshot external-connection-step-40-external-review.png | 95 |
| 41 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 35 |
| 42 | wait |  | ok | "migration(s) aplicada(s)" appeared | 6453 |
| 43 | expect |  | ok | "Usando o banco externo extdb em play-image-db" found 1× | 2 |
| 44 | eval | AC-BDA-15 | ok | eval → true | 1 |
| 45 | wait |  | ok | waited 20000ms | 20014 |
| 46 | screenshot |  | ok | screenshot external-connection-step-46-external-install.png | 95 |

## Network: 73 requests, 28 failed

