# Browser walkthrough — qa-card-resume

- Verdict: **PASS** (38/38 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-card-resume.json (sha256 ec32df5f8def)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-card-resume.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 1 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-42 | PASS | 7, 8 |  |
| AC-BGR-28 | PASS | 12, 13, 16, 17, 19, 21, 22, 23, 25, 28, 29, 32, 33, 36, 37 |  |
| AC-BGR-21 | PASS | 19, 21 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click css=[data-server-row="postgresql"] [data-server-action="detail"]
- Real boundary: (no boundary step proven)
- State change: text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Este app usa …"; eval → pedido; eval → seguindo; eval → instalado; eval → managed; css=[data-app-database-card][data-kind="none"] is visible; css=[data-app-database-card][data-kind="installed_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; "database":"ok" found 1×; "aioson_app_queue_probe" found 1×
- Visible result: visible: css=[data-server-dialog="uninstall"]; css=[data-app-database-card] contains "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play."; visible: css=[data-app-database-card][data-kind="none"]; visible: css=[data-app-database-card][data-kind="installed_server"]; css=[data-app-database-card] contains "PostgreSQL deste Play"; page shows "database":"ok"; page shows "aioson_app_queue_probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 284 |
| 1 | wait |  | ok | waited 2500ms | 2508 |
| 2 | wait css=[data-server-row="postgresql"] |  | ok | css=[data-server-row="postgresql"] is visible | 51 |
| 3 | click css=[data-server-row="postgresql"] [data-server-action="deta… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="detail"] | 61 |
| 4 | wait |  | ok | waited 1500ms | 1507 |
| 5 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 39 |
| 6 | wait |  | ok | waited 1500ms | 1513 |
| 7 | expect | AC-BGR-42 | ok | css=[data-server-dialog="uninstall"] is visible | 5 |
| 8 | click css=[data-server-confirm="uninstall"] | AC-BGR-42 | ok | click css=[data-server-confirm="uninstall"] | 49 |
| 9 | wait css=[data-server-row="postgresql"][data-server-state="remove… |  | ok | css=[data-server-row="postgresql"][data-server-state="removed"] is visible | 8002 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 333 |
| 11 | wait css=[data-app-database-card] |  | ok | css=[data-app-database-card] is visible | 42 |
| 12 | expect css=[data-app-database-card] | AC-BGR-28 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Este app usa …" | 37 |
| 13 | click css=[data-app-database-action="create"] | AC-BGR-28 | ok | click css=[data-app-database-action="create"] | 69 |
| 14 | wait css=[data-app-database-dialog="create"] |  | ok | css=[data-app-database-dialog="create"] is visible | 7 |
| 15 | wait |  | ok | waited 1000ms | 1007 |
| 16 | click css=[data-app-database-confirm="create"] | AC-BGR-28 | ok | click css=[data-app-database-confirm="create"] | 30 |
| 17 | eval | AC-BGR-28 | ok | eval → pedido | 315 |
| 18 | reload |  | ok | reloaded | 140 |
| 19 | eval | AC-BGR-21, AC-BGR-28 | ok | eval → seguindo | 14 |
| 20 | snapshot css=[data-app-database-card] |  | ok | aria snapshot: 6 lines | 56 |
| 21 | eval | AC-BGR-21, AC-BGR-28 | ok | eval → instalado | 14058 |
| 22 | eval | AC-BGR-28 | ok | eval → managed | 1023 |
| 23 | expect | AC-BGR-28 | ok | css=[data-app-database-card][data-kind="none"] is visible | 7 |
| 24 | snapshot css=[data-app-database-card] |  | ok | aria snapshot: 11 lines | 11 |
| 25 | click css=[data-app-database-action="create"] | AC-BGR-28 | ok | click css=[data-app-database-action="create"] | 50 |
| 26 | wait css=[data-app-database-dialog="create"] |  | ok | css=[data-app-database-dialog="create"] is visible | 5 |
| 27 | wait |  | ok | waited 1000ms | 1004 |
| 28 | click css=[data-app-database-confirm="create"] | AC-BGR-28 | ok | click css=[data-app-database-confirm="create"] | 36 |
| 29 | wait | AC-BGR-28 | ok | "Banco criado e migrations aplicadas" appeared | 5437 |
| 30 | reload |  | ok | reloaded | 174 |
| 31 | wait css=[data-app-database-card] |  | ok | css=[data-app-database-card] is visible | 54 |
| 32 | expect | AC-BGR-28 | ok | css=[data-app-database-card][data-kind="installed_server"] is visible | 6 |
| 33 | expect css=[data-app-database-card] | AC-BGR-28 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 32 |
| 34 | wait |  | ok | waited 8000ms | 8011 |
| 35 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 42 |
| 36 | expect | AC-BGR-28 | ok | "database":"ok" found 1× | 28 |
| 37 | expect | AC-BGR-28 | ok | "aioson_app_queue_probe" found 1× | 2 |

## Network: 158 requests, 60 failed

