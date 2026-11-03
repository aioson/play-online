# Browser walkthrough — qa-wizard-cancel-and-install

- Verdict: **PASS** (40/40 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-wizard-cancel-and-install.json (sha256 83b24de69899)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-wizard-cancel-and-install.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-02 | PASS | 3, 7 |  |
| AC-BDA-01 | PASS | 17, 31 |  |
| AC-BDA-03 | PASS | 18, 33, 34, 35, 37, 39 |  |
| AC-BDA-15 | PASS | 36 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="free-deck"] button
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: eval → url,envs,auth,review; eval → url,envs,auth,review; "Instalar db-probe" found 1×; css=[data-step="database"][data-database-plan="play_server"] is visible; "Instalar db-probe" found 1×; css=[data-step="database"][data-database-plan="play_server"] is visible; css=[data-step="auth-binding"] is visible; "novo, no servidor do Play (MariaDB)" found 1×; eval → clean; "database":"ok" found 1×
- Visible result: page shows "Instalar free-deck"; page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="play_server"]; page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="play_server"]; visible: css=[data-step="auth-binding"]; page shows "novo, no servidor do Play (MariaDB)"; page shows "database":"ok"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 177 |
| 1 | click css=[data-catalog-slug="free-deck"] button |  | ok | click css=[data-catalog-slug="free-deck"] button | 87 |
| 2 | expect |  | ok | "Instalar free-deck" found 1× | 108 |
| 3 | eval | AC-BDA-02 | ok | eval → url,envs,auth,review | 6 |
| 4 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "free-deck.127-0-0-1.sslip.io" | 14 |
| 5 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 50 |
| 6 | wait |  | ok | "FLOW_DECK_BOARD_TITLE" appeared | 92 |
| 7 | eval | AC-BDA-02 | ok | eval → url,envs,auth,review | 2 |
| 8 | click role=button[name="Cancelar"] >>first |  | ok | click role=button[name="Cancelar"] >>first | 60 |
| 9 | wait |  | ok | waited 3000ms | 3001 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 72 |
| 11 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 77 |
| 12 | expect |  | ok | "Instalar db-probe" found 1× | 116 |
| 13 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 11 |
| 14 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 46 |
| 15 | wait |  | ok | "DB_PROBE_TITLE" appeared | 84 |
| 16 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 49 |
| 17 | expect | AC-BDA-01 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 121 |
| 18 | click xpath=//*[@data-step='database']//button[normalize-space()='… | AC-BDA-03 | ok | click xpath=//*[@data-step='database']//button[normalize-space()='Cancelar'] | 44 |
| 19 | wait |  | ok | waited 3000ms | 3005 |
| 20 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 66 |
| 21 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 84 |
| 22 | expect |  | ok | "Instalar db-probe" found 1× | 116 |
| 23 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 9 |
| 24 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 37 |
| 25 | wait |  | ok | "DB_PROBE_TITLE" appeared | 95 |
| 26 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 37 |
| 27 | expect |  | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 118 |
| 28 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 33 |
| 29 | expect |  | ok | css=[data-step="auth-binding"] is visible | 106 |
| 30 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 153 |
| 31 | expect | AC-BDA-01 | ok | "novo, no servidor do Play (MariaDB)" found 1× | 2 |
| 32 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 39 |
| 33 | wait | AC-BDA-03 | ok | "Banco aioson_app_db_probe criado (MariaDB)" appeared | 3406 |
| 34 | wait | AC-BDA-03 | ok | "migration(s) aplicada(s)" appeared | 814 |
| 35 | wait | AC-BDA-03 | ok | "App instalado" appeared | 820 |
| 36 | eval | AC-BDA-15 | ok | eval → clean | 3 |
| 37 | wait | AC-BDA-03 | ok | url is https://play.127-0-0-1.sslip.io/apps | 3045 |
| 38 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 344 |
| 39 | expect | AC-BDA-03 | ok | "database":"ok" found 1× | 23 |

## Network: 102 requests, 38 failed

