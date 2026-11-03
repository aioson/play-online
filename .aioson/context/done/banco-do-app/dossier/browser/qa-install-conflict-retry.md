# Browser walkthrough — qa-install-conflict-retry

- Verdict: **PASS** (43/43 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-install-conflict-retry.json (sha256 500f65cb2e5e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-install-conflict-retry.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 65 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-01 | PASS | 7, 8, 10, 11, 12, 16 |  |
| AC-BDA-05 | PASS | 12 |  |
| AC-BDA-03 | PASS | 18, 19, 32, 42 |  |
| AC-BDA-07 | PASS | 20, 23, 24, 25, 27, 30, 31, 32, 34, 36, 42 |  |
| AC-BDA-15 | PASS | 21, 33 |  |
| AC-BDA-09 | PASS | 36, 37, 38, 39, 40 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="db-probe"] button
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: eval → url,envs,database,auth,review; eval → 0|nolabel; eval → 0; eval → clean; eval → watching; eval → new-failure-in-log; eval → 5; eval → resumed-after-last-line; eval → clean; css=[data-app-database-card][data-kind="play_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; css=[data-app-database-action="create"] is not visible; "database":"ok" found 1×
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="play_server"]; page shows "Um banco novo será criado para este app no servidor do Play (MariaDB)."; visible: css=[data-step="auth-binding"]; page shows "novo, no servidor do Play (MariaDB)"; page shows "aioson_app_db_probe"; page shows "provision_database"; page shows "Banco aioson_app_db_probe criado"; visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "Banco do app"; css=[data-app-database-card] contains "aioson_app_db_probe"; css=[data-app-database-card] contains "servidor do Play"; hidden: css=[data-app-database-action="create"]; page shows "database":"ok"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 1180 |
| 1 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 58 |
| 2 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 105 |
| 3 | expect |  | ok | "Instalar db-probe" found 1× | 349 |
| 4 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 41 |
| 5 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 30 |
| 6 | wait |  | ok | "DB_PROBE_TITLE" appeared | 209 |
| 7 | eval | AC-BDA-01 | ok | eval → url,envs,database,auth,review | 6 |
| 8 | eval | AC-BDA-01 | ok | eval → 0\|nolabel | 1 |
| 9 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 49 |
| 10 | expect | AC-BDA-01 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 116 |
| 11 | expect | AC-BDA-01 | ok | "Um banco novo será criado para este app no servidor do Play (MariaDB)." found 1× | 2 |
| 12 | eval | AC-BDA-01, AC-BDA-05 | ok | eval → 0 | 1 |
| 13 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 34 |
| 14 | expect |  | ok | css=[data-step="auth-binding"] is visible | 118 |
| 15 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 261 |
| 16 | expect | AC-BDA-01 | ok | "novo, no servidor do Play (MariaDB)" found 1× | 3 |
| 17 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 53 |
| 18 | wait | AC-BDA-03 | ok | "Instalação falhou no step" appeared | 324 |
| 19 | expect | AC-BDA-03 | ok | "aioson_app_db_probe" found 2× | 3 |
| 20 | expect | AC-BDA-07 | ok | "provision_database" found 2× | 2 |
| 21 | eval | AC-BDA-15 | ok | eval → clean | 2 |
| 22 | eval |  | ok | eval → watching | 2 |
| 23 | click role=button[name=/Retry/] | AC-BDA-07 | ok | click role=button[name=/Retry/] | 45 |
| 24 | wait | AC-BDA-07 | ok | "Tentativa 1/3." appeared | 192 |
| 25 | eval | AC-BDA-07 | ok | eval → new-failure-in-log | 2 |
| 26 | eval |  | ok | eval → 5 | 1 |
| 27 | eval | AC-BDA-07 | ok | eval → resumed-after-last-line | 1 |
| 28 | snapshot |  | ok | aria snapshot: 46 lines | 15 |
| 29 | wait |  | ok | waited 75000ms | 60005 |
| 30 | click role=button[name=/Retry/] | AC-BDA-07 | ok | click role=button[name=/Retry/] | 32 |
| 31 | wait | AC-BDA-07 | ok | "App instalado" appeared | 5431 |
| 32 | expect | AC-BDA-03, AC-BDA-07 | ok | "Banco aioson_app_db_probe criado" found 1× | 2 |
| 33 | eval | AC-BDA-15 | ok | eval → clean | 2 |
| 34 | wait | AC-BDA-07 | ok | url is https://play.127-0-0-1.sslip.io/apps | 2617 |
| 35 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 292 |
| 36 | expect | AC-BDA-07, AC-BDA-09 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 48 |
| 37 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 34 |
| 38 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 8 |
| 39 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 8 |
| 40 | expect | AC-BDA-09 | ok | css=[data-app-database-action="create"] is not visible | 2 |
| 41 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 284 |
| 42 | expect | AC-BDA-03, AC-BDA-07 | ok | "database":"ok" found 1× | 31 |

## Network: 72 requests, 21 failed

