# Browser walkthrough — install-retry-resumes

- Verdict: **PASS** (34/34 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/install-retry-resumes.json (sha256 cb1bca6815f5)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/install-retry-resumes.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 184 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-07 | PASS | 21, 25, 26, 27, 29, 30, 32 |  |
| AC-BDA-03 | PASS | 22, 27 |  |
| AC-BDA-09 | PASS | 32, 33 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: css=[data-catalog-slug="db-probe"] button is visible; "Instalar db-probe" found 1×; css=[data-step="database"][data-database-plan="play_server"] is visible; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "aioson_app_db_probe" found 2×; "Banco aioson_app_db_probe criado (MariaDB)" found 1×; eval → /apps; css=[data-app-database-card][data-kind="play_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="play_server"]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "aioson_app_db_probe"; page shows "Banco aioson_app_db_probe criado (MariaDB)"; visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "aioson_app_db_probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 105 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 51 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 13 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 55 |
| 4 | wait |  | ok | waited 8000ms | 8006 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 135 |
| 6 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 39 |
| 7 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 40 |
| 8 | wait |  | ok | waited 3000ms | 3012 |
| 9 | expect |  | ok | "Instalar db-probe" found 1× | 5 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 15 |
| 11 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 60 |
| 12 | wait |  | ok | "DB_PROBE_TITLE" appeared | 93 |
| 13 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 32 |
| 14 | expect |  | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 107 |
| 15 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 42 |
| 16 | expect |  | ok | css=[data-step="auth-binding"] is visible | 438 |
| 17 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 154 |
| 18 | wait |  | ok | waited 4000ms | 4008 |
| 19 | expect |  | ok | "Revisão" found 2× | 4 |
| 20 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 33 |
| 21 | wait | AC-BDA-07 | ok | "Instalação falhou no step" appeared | 221 |
| 22 | expect | AC-BDA-03 | ok | "aioson_app_db_probe" found 2× | 3 |
| 23 | screenshot |  | ok | screenshot install-retry-resumes-step-23-conflict-card.png | 95 |
| 24 | wait |  | ok | waited 20000ms | 20010 |
| 25 | click role=button[name=/Retry/] | AC-BDA-07 | ok | click role=button[name=/Retry/] | 35 |
| 26 | wait | AC-BDA-07 | ok | "migration(s) aplicada(s)" appeared | 5429 |
| 27 | expect | AC-BDA-03, AC-BDA-07 | ok | "Banco aioson_app_db_probe criado (MariaDB)" found 1× | 2 |
| 28 | screenshot |  | ok | screenshot install-retry-resumes-step-28-retry-stream.png | 103 |
| 29 | wait | AC-BDA-07 | ok | url is https://play.127-0-0-1.sslip.io/apps | 2502 |
| 30 | eval | AC-BDA-07 | ok | eval → /apps | 5 |
| 31 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 228 |
| 32 | expect | AC-BDA-07, AC-BDA-09 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 42 |
| 33 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 38 |

## Network: 95 requests, 29 failed

