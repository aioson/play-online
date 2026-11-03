# Browser walkthrough — wizard-debian-legacy-role

- Verdict: **PASS** (34/34 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/wizard-debian-legacy-role.json (sha256 e1976b3a478d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/wizard-debian-legacy-role.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-29 | PASS | 13, 14, 15, 16, 28, 29, 30 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-catalog-slug="queue-probe"] button is visible; css=[data-step="database"][data-database-plan="external"] is visible; css=[data-database-reason="legacy_postgres_role"] is visible; "rode o install.sh de novo para o Play criar bancos nele" found 1×; css=[data-database-connection-field] is visible; css=[data-catalog-slug="db-probe"] button is visible; css=[data-step="database"][data-database-plan="install_server"] is visible; "Este app usa MySQL, e o MySQL desta distribuição (MariaDB) ainda não está instalado neste Play" found 1×; "Instalar MariaDB e continuar" found 1×
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-step="database"][data-database-plan="external"]; visible: css=[data-database-reason="legacy_postgres_role"]; page shows "rode o install.sh de novo para o Play criar bancos nele"; visible: css=[data-database-connection-field]; visible: css=[data-catalog-slug="db-probe"] button; visible: css=[data-step="database"][data-database-plan="install_server"]; page shows "Este app usa MySQL, e o MySQL desta distribuição (MariaDB) ainda não está instalado neste Play"; page shows "Instalar MariaDB e continuar"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 190 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 55 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 56 |
| 4 | wait |  | ok | waited 8000ms | 8009 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 88 |
| 6 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 30 |
| 7 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 41 |
| 8 | wait |  | ok | waited 3000ms | 3004 |
| 9 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 9 |
| 10 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 47 |
| 11 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 216 |
| 12 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 32 |
| 13 | expect | AC-BGR-29 | ok | css=[data-step="database"][data-database-plan="external"] is visible | 110 |
| 14 | expect | AC-BGR-29 | ok | css=[data-database-reason="legacy_postgres_role"] is visible | 2 |
| 15 | expect | AC-BGR-29 | ok | "rode o install.sh de novo para o Play criar bancos nele" found 1× | 2 |
| 16 | expect | AC-BGR-29 | ok | css=[data-database-connection-field] is visible | 1 |
| 17 | screenshot |  | ok | screenshot wizard-debian-legacy-role-step-17-debian-legacy-role.png | 97 |
| 18 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 37 |
| 19 | wait |  | ok | waited 4000ms | 4012 |
| 20 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 74 |
| 21 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 35 |
| 22 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 50 |
| 23 | wait |  | ok | waited 3000ms | 3009 |
| 24 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 10 |
| 25 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 44 |
| 26 | wait |  | ok | "DB_PROBE_TITLE" appeared | 196 |
| 27 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 36 |
| 28 | expect | AC-BGR-29 | ok | css=[data-step="database"][data-database-plan="install_server"] is visible | 121 |
| 29 | expect | AC-BGR-29 | ok | "Este app usa MySQL, e o MySQL desta distribuição (MariaDB) ainda não está instalado neste Play" found 1× | 3 |
| 30 | expect | AC-BGR-29 | ok | "Instalar MariaDB e continuar" found 1× | 2 |
| 31 | screenshot |  | ok | screenshot wizard-debian-legacy-role-step-31-debian-mysql-offer.png | 121 |
| 32 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 44 |
| 33 | wait |  | ok | waited 4000ms | 4007 |

## Network: 99 requests, 30 failed

