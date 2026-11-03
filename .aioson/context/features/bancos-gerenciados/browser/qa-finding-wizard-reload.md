# Browser walkthrough — qa-finding-wizard-reload

- Verdict: **PASS** (65/65 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-finding-wizard-reload.json (sha256 ac6bdbbdfe6a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-finding-wizard-reload.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 131 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-30 | PASS | 29, 40, 41, 43, 44, 48, 49, 57, 62 |  |
| AC-BGR-26 | PASS | 30, 33, 37, 38, 49, 54, 56, 61, 64 |  |
| AC-BGR-21 | PASS | 31, 33, 34, 37, 39, 43 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click css=[data-server-row="redis-cache"] [data-server-action="detail"]
- Real boundary: (no boundary step proven)
- State change: css=[data-server-dialog="uninstall"] is visible; css=[data-catalog-slug="queue-probe"] button is visible; css=[data-redis-block][data-redis-plan="install"] is visible; eval → seguindo; css=[data-database-action="install-server"] is not visible; eval → done; eval → done; "Um banco novo será criado no PostgreSQL deste Play" found 1×; "instalado e no ar" found 1×; eval → seguindo; css=[data-redis-action="install-server"] is not visible; eval → managed; eval → managed; eval → managed; css=[data-database-action="next"][disabled] is not visible; css=[data-step="auth-binding"] is visible; "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1×; css=[data-app-database-card][data-kind="installed_server"] is visible; css=[data-app-redis-card][data-kind="managed"] is visible; "database":"ok" found 1×
- Visible result: visible: css=[data-server-dialog="uninstall"]; visible: css=[data-server-dialog="uninstall"]; visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-redis-block][data-redis-plan="install"]; hidden: css=[data-database-action="install-server"]; page shows "Um banco novo será criado no PostgreSQL deste Play"; page shows "instalado e no ar"; hidden: css=[data-redis-action="install-server"]; hidden: css=[data-database-action="next"][disabled]; visible: css=[data-step="auth-binding"]; page shows "novo, no PostgreSQL deste Play (aioson_app_queue_probe)"; visible: css=[data-app-database-card][data-kind="installed_server"]; visible: css=[data-app-redis-card][data-kind="managed"]; page shows "database":"ok"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 260 |
| 1 | wait |  | ok | waited 2500ms | 2507 |
| 2 | wait css=[data-server-row="redis-cache"] |  | ok | css=[data-server-row="redis-cache"] is visible | 47 |
| 3 | click css=[data-server-row="redis-cache"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-cache"] [data-server-action="detail"] | 36 |
| 4 | wait |  | ok | waited 1500ms | 1512 |
| 5 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 35 |
| 6 | wait |  | ok | waited 1500ms | 1500 |
| 7 | expect |  | ok | css=[data-server-dialog="uninstall"] is visible | 4 |
| 8 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 39 |
| 9 | wait css=[data-server-row="redis-cache"][data-server-state="remov… |  | ok | css=[data-server-row="redis-cache"][data-server-state="removed"] is visible | 2381 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 241 |
| 11 | wait |  | ok | waited 2500ms | 2501 |
| 12 | wait css=[data-server-row="redis-queue"] |  | ok | css=[data-server-row="redis-queue"] is visible | 30 |
| 13 | click css=[data-server-row="redis-queue"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="detail"] | 27 |
| 14 | wait |  | ok | waited 1500ms | 1512 |
| 15 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 40 |
| 16 | wait |  | ok | waited 1500ms | 1501 |
| 17 | expect |  | ok | css=[data-server-dialog="uninstall"] is visible | 3 |
| 18 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 28 |
| 19 | wait css=[data-server-row="redis-queue"][data-server-state="remov… |  | ok | css=[data-server-row="redis-queue"][data-server-state="removed"] is visible | 5444 |
| 20 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 110 |
| 21 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 45 |
| 22 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 41 |
| 23 | wait |  | ok | waited 3000ms | 3011 |
| 24 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 32 |
| 25 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 45 |
| 26 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 213 |
| 27 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 37 |
| 28 | wait |  | ok | "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" appeared | 85 |
| 29 | expect | AC-BGR-30 | ok | css=[data-redis-block][data-redis-plan="install"] is visible | 2 |
| 30 | click css=[data-database-action="install-server"] | AC-BGR-26 | ok | click css=[data-database-action="install-server"] | 55 |
| 31 | wait | AC-BGR-21 | ok | "Pedido ao auxiliar de instalação" appeared | 101 |
| 32 | reload |  | ok | reloaded | 105 |
| 33 | eval | AC-BGR-21, AC-BGR-26 | ok | eval → seguindo | 325 |
| 34 | expect | AC-BGR-21 | ok | css=[data-database-action="install-server"] is not visible | 33 |
| 35 | snapshot css=main |  | ok | aria snapshot: 17 lines | 19 |
| 36 | eval |  | ok | eval → done | 17109 |
| 37 | eval | AC-BGR-21, AC-BGR-26 | ok | eval → done | 1 |
| 38 | expect | AC-BGR-26 | ok | "Um banco novo será criado no PostgreSQL deste Play" found 1× | 7 |
| 39 | expect | AC-BGR-21 | ok | "instalado e no ar" found 1× | 4 |
| 40 | click css=[data-redis-action="install-server"] | AC-BGR-30 | ok | click css=[data-redis-action="install-server"] | 36 |
| 41 | wait | AC-BGR-30 | ok | "Instalando o Redis cache neste Play" appeared | 96 |
| 42 | reload |  | ok | reloaded | 109 |
| 43 | eval | AC-BGR-21, AC-BGR-30 | ok | eval → seguindo | 316 |
| 44 | expect | AC-BGR-30 | ok | css=[data-redis-action="install-server"] is not visible | 40 |
| 45 | snapshot css=main |  | ok | aria snapshot: 16 lines | 25 |
| 46 | eval |  | ok | eval → managed | 18112 |
| 47 | eval |  | ok | eval → managed | 2 |
| 48 | eval | AC-BGR-30 | ok | eval → managed | 1 |
| 49 | expect | AC-BGR-26, AC-BGR-30 | ok | css=[data-database-action="next"][disabled] is not visible | 3 |
| 50 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 44 |
| 51 | expect |  | ok | css=[data-step="auth-binding"] is visible | 105 |
| 52 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 27 |
| 53 | wait |  | ok | waited 4000ms | 4011 |
| 54 | expect | AC-BGR-26 | ok | "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1× | 9 |
| 55 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 33 |
| 56 | wait | AC-BGR-26 | ok | "migration(s) aplicada(s)" appeared | 8514 |
| 57 | wait | AC-BGR-30 | ok | "Usuário Redis queue-probe criado, só com as chaves queue-probe:*" appeared | 5 |
| 58 | wait |  | ok | waited 20000ms | 20012 |
| 59 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 315 |
| 60 | wait |  | ok | waited 2000ms | 2015 |
| 61 | expect | AC-BGR-26 | ok | css=[data-app-database-card][data-kind="installed_server"] is visible | 33 |
| 62 | expect | AC-BGR-30 | ok | css=[data-app-redis-card][data-kind="managed"] is visible | 3 |
| 63 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 116 |
| 64 | expect | AC-BGR-26 | ok | "database":"ok" found 1× | 40 |

## Network: 200 requests, 118 failed

