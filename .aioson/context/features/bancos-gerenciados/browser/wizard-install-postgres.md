# Browser walkthrough — wizard-install-postgres

- Verdict: **PASS** (59/59 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/wizard-install-postgres.json (sha256 6b511d1ec20a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/wizard-install-postgres.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (5 file(s), 297 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-26 | PASS | 14, 15, 16, 26, 27, 30, 31, 32, 33, 34, 41, 44, 45, 46, 52, 53, 56, 57, 58 |  |
| AC-BGR-27 | PASS | 17, 21, 22 |  |
| AC-BGR-21 | PASS | 33 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-catalog-slug="queue-probe"] button is visible; "Instalar queue-probe" found 1×; css=[data-step="database"][data-database-plan="install_server"] is visible; "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" found 1×; css=[data-database-action="next"][disabled] is visible; "Prefiro informar um banco externo" found 1×; css=[data-database-connection-field] is visible; "Conexão externa: o Play não cria nem apaga este banco" found 1×; eval → pedido; "Pedido ao auxiliar de instalação" found 1×; eval → done; eval → done; "Um banco novo será criado no PostgreSQL deste Play" found 1×; "Banco aioson_app_queue_probe e usuário só dele" found 1×; "instalado e no ar" found 1×; css=[data-database-action="next"][disabled] is not visible; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1×; "Criando o banco do app no PostgreSQL deste Play" found 1×; "Banco aioson_app_queue_probe criado (PostgreSQL)" found 1×; eval → true; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; css=[data-app-database-card][data-kind="installed_server"] is visible; "database":"ok" found 1×; "aioson_app_queue_probe" found 1×; "engine":"postgresql" found 1×
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; page shows "Instalar queue-probe"; visible: css=[data-step="database"][data-database-plan="install_server"]; page shows "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play"; visible: css=[data-database-action="next"][disabled]; page shows "Prefiro informar um banco externo"; visible: css=[data-database-connection-field]; page shows "Conexão externa: o Play não cria nem apaga este banco"; page shows "Pedido ao auxiliar de instalação"; page shows "Um banco novo será criado no PostgreSQL deste Play"; page shows "Banco aioson_app_queue_probe e usuário só dele"; page shows "instalado e no ar"; hidden: css=[data-database-action="next"][disabled]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "novo, no PostgreSQL deste Play (aioson_app_queue_probe)"; page shows "Criando o banco do app no PostgreSQL deste Play"; page shows "Banco aioson_app_queue_probe criado (PostgreSQL)"; css=[data-app-database-card] contains "PostgreSQL deste Play"; visible: css=[data-app-database-card][data-kind="installed_server"]; page shows "database":"ok"; page shows "aioson_app_queue_probe"; page shows "engine":"postgresql"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 136 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 52 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 9 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 53 |
| 4 | wait |  | ok | waited 8000ms | 8015 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 100 |
| 6 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 28 |
| 7 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 46 |
| 8 | wait |  | ok | waited 3000ms | 3003 |
| 9 | expect |  | ok | "Instalar queue-probe" found 1× | 4 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 9 |
| 11 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 48 |
| 12 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 206 |
| 13 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 43 |
| 14 | expect | AC-BGR-26 | ok | css=[data-step="database"][data-database-plan="install_server"] is visible | 113 |
| 15 | expect | AC-BGR-26 | ok | "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" found 1× | 1 |
| 16 | expect | AC-BGR-26 | ok | css=[data-database-action="next"][disabled] is visible | 2 |
| 17 | expect | AC-BGR-27 | ok | "Prefiro informar um banco externo" found 1× | 1 |
| 18 | screenshot |  | ok | screenshot wizard-install-postgres-step-18-wizard-pg-missing.png | 98 |
| 19 | click css=[data-database-action="prefer-external"] |  | ok | click css=[data-database-action="prefer-external"] | 35 |
| 20 | wait css=[data-step="database"][data-database-plan="external"] |  | ok | css=[data-step="database"][data-database-plan="external"] is visible | 96 |
| 21 | expect | AC-BGR-27 | ok | css=[data-database-connection-field] is visible | 2 |
| 22 | expect | AC-BGR-27 | ok | "Conexão externa: o Play não cria nem apaga este banco" found 1× | 2 |
| 23 | click css=[data-database-action="back-to-play"] |  | ok | click css=[data-database-action="back-to-play"] | 17 |
| 24 | wait css=[data-step="database"][data-database-plan="install_serve… |  | ok | css=[data-step="database"][data-database-plan="install_server"] is visible | 85 |
| 25 | click css=[data-database-action="install-server"] |  | ok | click css=[data-database-action="install-server"] | 33 |
| 26 | eval | AC-BGR-26 | ok | eval → pedido | 307 |
| 27 | expect | AC-BGR-26 | ok | "Pedido ao auxiliar de instalação" found 1× | 1422 |
| 28 | screenshot |  | ok | screenshot wizard-install-postgres-step-28-wizard-pg-installing.png | 105 |
| 29 | eval |  | ok | eval → done | 24172 |
| 30 | eval | AC-BGR-26 | ok | eval → done | 2 |
| 31 | expect | AC-BGR-26 | ok | "Um banco novo será criado no PostgreSQL deste Play" found 1× | 2 |
| 32 | expect | AC-BGR-26 | ok | "Banco aioson_app_queue_probe e usuário só dele" found 1× | 1 |
| 33 | expect | AC-BGR-21, AC-BGR-26 | ok | "instalado e no ar" found 1× | 1 |
| 34 | expect | AC-BGR-26 | ok | css=[data-database-action="next"][disabled] is not visible | 1 |
| 35 | screenshot |  | ok | screenshot wizard-install-postgres-step-35-wizard-pg-installed.png | 85 |
| 36 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 30 |
| 37 | expect |  | ok | css=[data-step="auth-binding"] is visible | 114 |
| 38 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 36 |
| 39 | wait |  | ok | waited 4000ms | 4015 |
| 40 | expect |  | ok | "Revisão" found 2× | 2 |
| 41 | expect | AC-BGR-26 | ok | "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1× | 2 |
| 42 | screenshot |  | ok | screenshot wizard-install-postgres-step-42-wizard-pg-review.png | 79 |
| 43 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 36 |
| 44 | wait | AC-BGR-26 | ok | "migration(s) aplicada(s)" appeared | 6961 |
| 45 | expect | AC-BGR-26 | ok | "Criando o banco do app no PostgreSQL deste Play" found 1× | 1 |
| 46 | expect | AC-BGR-26 | ok | "Banco aioson_app_queue_probe criado (PostgreSQL)" found 1× | 1 |
| 47 | eval |  | ok | eval → true | 1 |
| 48 | wait |  | ok | waited 20000ms | 20012 |
| 49 | screenshot |  | ok | screenshot wizard-install-postgres-step-49-wizard-pg-install-stream.png | 86 |
| 50 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 135 |
| 51 | wait |  | ok | waited 2000ms | 2012 |
| 52 | expect css=[data-app-database-card] | AC-BGR-26 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 24 |
| 53 | expect | AC-BGR-26 | ok | css=[data-app-database-card][data-kind="installed_server"] is visible | 20 |
| 54 | screenshot |  | ok | screenshot wizard-install-postgres-step-54-wizard-pg-app-card.png | 94 |
| 55 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 138 |
| 56 | expect | AC-BGR-26 | ok | "database":"ok" found 1× | 24 |
| 57 | expect | AC-BGR-26 | ok | "aioson_app_queue_probe" found 1× | 2 |
| 58 | expect | AC-BGR-26 | ok | "engine":"postgresql" found 1× | 2 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 144 requests, 57 failed

