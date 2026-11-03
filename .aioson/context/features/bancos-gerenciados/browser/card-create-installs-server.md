# Browser walkthrough — card-create-installs-server

- Verdict: **PASS** (23/23 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/card-create-installs-server.json (sha256 60a179f65f06)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/card-create-installs-server.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 88 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-28 | PASS | 2, 3, 4, 8, 12, 16, 17, 18, 21, 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/queue-probe
- Trigger: click css=[data-app-database-action="create"]
- Real boundary: (no boundary step proven)
- State change: eval → true; eval → ok; eval → ok; eval → ok; "database":"ok" found 1×; "engine":"postgresql" found 1×
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; visible: css=[data-app-database-plan="install_server"]; css=[data-app-database-dialog="create"] contains "O Play instala o PostgreSQL (pacote da distribuição, escutando só em 127.0.0.1)"; css=[data-app-database-install] contains "Pedido ao auxiliar de instalação"; css=[data-app-database-card] contains "PostgreSQL deste Play"; css=[data-app-database-card] contains "aioson_app_queue_probe"; page shows "database":"ok"; page shows "engine":"postgresql"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 213 |
| 1 | wait css=[data-app-database-card] |  | ok | css=[data-app-database-card] is visible | 60 |
| 2 | expect | AC-BGR-28 | ok | css=[data-app-database-card][data-kind="none"] is visible | 9 |
| 3 | expect | AC-BGR-28 | ok | css=[data-app-database-plan="install_server"] is visible | 4 |
| 4 | eval | AC-BGR-28 | ok | eval → true | 3 |
| 5 | screenshot |  | ok | screenshot card-create-installs-server-step-05-card-pg-missing.png | 130 |
| 6 | click css=[data-app-database-action="create"] |  | ok | click css=[data-app-database-action="create"] | 94 |
| 7 | wait css=[data-app-database-dialog="create"] |  | ok | css=[data-app-database-dialog="create"] is visible | 4 |
| 8 | expect css=[data-app-database-dialog="create"] | AC-BGR-28 | ok | text of css=[data-app-database-dialog="create"] (1): "Criar banco para queue-probe?O Play instala o PostgreSQL (pacote da distribuição, escutando só em 127.0.0.1), cria nele …" | 22 |
| 9 | wait |  | ok | waited 800ms | 802 |
| 10 | click css=[data-app-database-confirm="create"] |  | ok | click css=[data-app-database-confirm="create"] | 22 |
| 11 | wait css=[data-app-database-install] |  | ok | css=[data-app-database-install] is visible | 202 |
| 12 | expect css=[data-app-database-install] | AC-BGR-28 | ok | text of css=[data-app-database-install] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql da distribuição" | 1528 |
| 13 | screenshot |  | ok | screenshot card-create-installs-server-step-13-card-pg-installing.png | 83 |
| 14 | eval |  | ok | eval → ok | 24207 |
| 15 | eval |  | ok | eval → ok | 1 |
| 16 | eval | AC-BGR-28 | ok | eval → ok | 0 |
| 17 | expect css=[data-app-database-card] | AC-BGR-28 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Banco criado …" | 3 |
| 18 | expect css=[data-app-database-card] | AC-BGR-28 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Banco criado …" | 3 |
| 19 | screenshot |  | ok | screenshot card-create-installs-server-step-19-card-pg-created.png | 76 |
| 20 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 57 |
| 21 | expect | AC-BGR-28 | ok | "database":"ok" found 1× | 22 |
| 22 | expect | AC-BGR-28 | ok | "engine":"postgresql" found 1× | 2 |

## Network: 67 requests, 39 failed

