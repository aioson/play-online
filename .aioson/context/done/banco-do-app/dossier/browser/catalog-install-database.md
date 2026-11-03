# Browser walkthrough — catalog-install-database

- Verdict: **PASS** (41/41 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/catalog-install-database.json (sha256 1e13b162d6a6)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/catalog-install-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (5 file(s), 235 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-01 | PASS | 13, 14, 16, 17, 18, 25 |  |
| AC-BDA-05 | PASS | 18 |  |
| AC-BDA-03 | PASS | 28, 29, 35, 39, 40 |  |
| AC-BDA-15 | PASS | 30 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: css=[data-catalog-slug="db-probe"] button is visible; "Instalar db-probe" found 1×; text of role=navigation[name="Install progress"] (1): "URLEnvsBanco de dadosAuthRevisão"; eval → true; css=[data-step="database"][data-database-plan="play_server"] is visible; "Um banco novo será criado para este app no servidor do Play (MariaDB)." found 1×; eval → 0; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "novo, no servidor do Play (MariaDB)" found 1×; "Banco aioson_app_db_probe criado (MariaDB)" found 1×; eval → true; "db-probe" found 9×; "database":"ok" found 1×; "aioson_app_db_probe" found 1×
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; page shows "Instalar db-probe"; role=navigation[name="Install progress"] contains "Banco de dados"; visible: css=[data-step="database"][data-database-plan="play_server"]; page shows "Um banco novo será criado para este app no servidor do Play (MariaDB)."; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "novo, no servidor do Play (MariaDB)"; page shows "Banco aioson_app_db_probe criado (MariaDB)"; page shows "db-probe"; page shows "database":"ok"; page shows "aioson_app_db_probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 99 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 54 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 22 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 55 |
| 4 | wait |  | ok | waited 8000ms | 8008 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 89 |
| 6 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 45 |
| 7 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 36 |
| 8 | wait |  | ok | waited 3000ms | 3008 |
| 9 | expect |  | ok | "Instalar db-probe" found 1× | 4 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 12 |
| 11 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 47 |
| 12 | wait |  | ok | "DB_PROBE_TITLE" appeared | 95 |
| 13 | expect role=navigation[name="Install progress"] | AC-BDA-01 | ok | text of role=navigation[name="Install progress"] (1): "URLEnvsBanco de dadosAuthRevisão" | 35 |
| 14 | eval | AC-BDA-01 | ok | eval → true | 2 |
| 15 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 34 |
| 16 | expect | AC-BDA-01 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 112 |
| 17 | expect | AC-BDA-01 | ok | "Um banco novo será criado para este app no servidor do Play (MariaDB)." found 1× | 3 |
| 18 | eval | AC-BDA-01, AC-BDA-05 | ok | eval → 0 | 1 |
| 19 | screenshot |  | ok | screenshot catalog-install-database-step-19-database-step.png | 113 |
| 20 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 36 |
| 21 | expect |  | ok | css=[data-step="auth-binding"] is visible | 109 |
| 22 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 152 |
| 23 | wait |  | ok | waited 4000ms | 4001 |
| 24 | expect |  | ok | "Revisão" found 2× | 3 |
| 25 | expect | AC-BDA-01 | ok | "novo, no servidor do Play (MariaDB)" found 1× | 2 |
| 26 | screenshot |  | ok | screenshot catalog-install-database-step-26-review.png | 82 |
| 27 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 34 |
| 28 | wait | AC-BDA-03 | ok | "migration(s) aplicada(s)" appeared | 4430 |
| 29 | expect | AC-BDA-03 | ok | "Banco aioson_app_db_probe criado (MariaDB)" found 1× | 1 |
| 30 | eval | AC-BDA-15 | ok | eval → true | 2 |
| 31 | wait |  | ok | waited 20000ms | 20009 |
| 32 | screenshot |  | ok | screenshot catalog-install-database-step-32-install-stream.png | 86 |
| 33 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 92 |
| 34 | wait |  | ok | waited 2000ms | 2008 |
| 35 | expect | AC-BDA-03 | ok | "db-probe" found 9× | 23 |
| 36 | snapshot |  | ok | aria snapshot: 79 lines | 18 |
| 37 | screenshot |  | ok | screenshot catalog-install-database-step-37-app-detail.png | 93 |
| 38 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 41 |
| 39 | expect | AC-BDA-03 | ok | "database":"ok" found 1× | 26 |
| 40 | expect | AC-BDA-03 | ok | "aioson_app_db_probe" found 1× | 2 |

## Network: 100 requests, 38 failed

