# Browser walkthrough — wizard-debian-postgres

- Verdict: **PASS** (23/23 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/wizard-debian-postgres.json (sha256 295093576afb)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/wizard-debian-postgres.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-29 | PASS | 8, 9, 15, 17, 18, 21, 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="queue-probe"] button
- Real boundary: (no boundary step proven)
- State change: "database":"ok" found 1×; "engine":"postgresql" found 1×
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-step="database"][data-database-plan="play_server"]; page shows "Um banco novo será criado para este app no servidor do Play (PostgreSQL)."; visible: css=[data-step="auth-binding"]; page shows "novo, no servidor do Play (PostgreSQL)"; page shows "Banco aioson_app_queue_probe criado (PostgreSQL)"; page shows "database":"ok"; page shows "engine":"postgresql"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 388 |
| 1 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 49 |
| 2 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 64 |
| 3 | wait |  | ok | waited 3000ms | 3005 |
| 4 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 12 |
| 5 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 49 |
| 6 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 207 |
| 7 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 41 |
| 8 | expect | AC-BGR-29 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 114 |
| 9 | expect | AC-BGR-29 | ok | "Um banco novo será criado para este app no servidor do Play (PostgreSQL)." found 1× | 2 |
| 10 | screenshot |  | ok | screenshot wizard-debian-postgres-step-10-debian-pg-play-server.png | 98 |
| 11 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 36 |
| 12 | expect |  | ok | css=[data-step="auth-binding"] is visible | 115 |
| 13 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 35 |
| 14 | wait |  | ok | waited 4000ms | 4014 |
| 15 | expect | AC-BGR-29 | ok | "novo, no servidor do Play (PostgreSQL)" found 1× | 2 |
| 16 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 17 |
| 17 | wait | AC-BGR-29 | ok | "migration(s) aplicada(s)" appeared | 4353 |
| 18 | expect | AC-BGR-29 | ok | "Banco aioson_app_queue_probe criado (PostgreSQL)" found 1× | 1 |
| 19 | wait |  | ok | waited 20000ms | 20011 |
| 20 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 31 |
| 21 | expect | AC-BGR-29 | ok | "database":"ok" found 1× | 20 |
| 22 | expect | AC-BGR-29 | ok | "engine":"postgresql" found 1× | 2 |

## Network: 48 requests, 11 failed

