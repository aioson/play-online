# Browser walkthrough — correction-reload-resume

- Verdict: **PASS** (89/89 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/correction-reload-resume.json (sha256 038fcf37c37e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/correction-reload-resume.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (6 file(s), 328 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-31 | PASS | 7 |  |
| AC-BGR-26 | PASS | 47, 50, 53, 58, 59, 71, 72, 79, 81, 86 |  |
| AC-BGR-30 | PASS | 48, 62, 63, 65, 66, 70, 72, 82, 87 |  |
| AC-BGR-21 | PASS | 51, 53, 54, 55, 58, 60, 65 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/queue-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: (no boundary step proven)
- State change: css=[data-server-dialog="uninstall"] is visible; css=[data-server-dialog="uninstall"] is visible; css=[data-server-dialog="uninstall"] is visible; css=[data-catalog-slug="queue-probe"] button is visible; css=[data-step="database"][data-database-plan="install_server"] is visible; css=[data-redis-block][data-redis-plan="install"] is visible; eval → pedido; "Pedido ao auxiliar de instalação" found 1×; eval → seguindo; css=[data-database-action="install-server"] is not visible; "Pedido ao auxiliar de instalação" found 1×; eval → done; eval → done; "Um banco novo será criado no PostgreSQL deste Play" found 1×; "instalado e no ar" found 1×; eval → pedido; "Instalando o Redis cache neste Play" found 1×; eval → seguindo; css=[data-redis-action="install-server"] is not visible; eval → managed; eval → managed; eval → managed; "Um banco novo será criado no PostgreSQL deste Play" found 1×; css=[data-database-action="next"][disabled] is not visible; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1×; css=[data-app-database-card][data-kind="installed_server"] is visible; css=[data-app-redis-card][data-kind="managed"] is visible
- Visible result: css=[data-uninstall-database="installed_server"] contains "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados."; css=[data-uninstall-redis] contains "queue-probe:"; visible: css=[data-server-dialog="uninstall"]; visible: css=[data-server-dialog="uninstall"]; visible: css=[data-server-dialog="uninstall"]; visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-step="database"][data-database-plan="install_server"]; visible: css=[data-redis-block][data-redis-plan="install"]; page shows "Pedido ao auxiliar de instalação"; hidden: css=[data-database-action="install-server"]; page shows "Pedido ao auxiliar de instalação"; page shows "Um banco novo será criado no PostgreSQL deste Play"; page shows "instalado e no ar"; page shows "Instalando o Redis cache neste Play"; hidden: css=[data-redis-action="install-server"]; page shows "Um banco novo será criado no PostgreSQL deste Play"; hidden: css=[data-database-action="next"][disabled]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "novo, no PostgreSQL deste Play (aioson_app_queue_probe)"; visible: css=[data-app-database-card][data-kind="installed_server"]; visible: css=[data-app-redis-card][data-kind="managed"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 426 |
| 1 | wait |  | ok | "Zona de perigo" appeared | 76 |
| 2 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 95 |
| 3 | wait css=[data-uninstall-dialog] |  | ok | css=[data-uninstall-dialog] is visible | 11 |
| 4 | wait |  | ok | waited 800ms | 804 |
| 5 | snapshot css=[data-uninstall-dialog] |  | ok | aria snapshot: 10 lines | 13 |
| 6 | expect css=[data-uninstall-database="installed_server"] |  | ok | text of css=[data-uninstall-database="installed_server"] (1): "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados." | 24 |
| 7 | expect css=[data-uninstall-redis] | AC-BGR-31 | ok | text of css=[data-uninstall-redis] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…" | 2 |
| 8 | fill role=textbox[name="Digite queue-probe para confirmar:"] |  | ok | filled role=textbox[name="Digite queue-probe para confirmar:"] with "queue-probe" | 14 |
| 9 | click css=[data-uninstall-confirm] |  | ok | click css=[data-uninstall-confirm] | 37 |
| 10 | wait |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 768 |
| 11 | wait |  | ok | waited 2000ms | 2015 |
| 12 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 257 |
| 13 | wait css=[data-server-row="postgresql"] |  | ok | css=[data-server-row="postgresql"] is visible | 67 |
| 14 | click css=[data-server-row="postgresql"] [data-server-action="deta… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="detail"] | 47 |
| 15 | wait |  | ok | waited 1500ms | 1504 |
| 16 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 31 |
| 17 | wait |  | ok | waited 1500ms | 1501 |
| 18 | expect |  | ok | css=[data-server-dialog="uninstall"] is visible | 4 |
| 19 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 50 |
| 20 | wait css=[data-server-row="postgresql"][data-server-state="remove… |  | ok | css=[data-server-row="postgresql"][data-server-state="removed"] is visible | 5401 |
| 21 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 238 |
| 22 | wait css=[data-server-row="redis-cache"] |  | ok | css=[data-server-row="redis-cache"] is visible | 119 |
| 23 | click css=[data-server-row="redis-cache"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-cache"] [data-server-action="detail"] | 47 |
| 24 | wait |  | ok | waited 1500ms | 1501 |
| 25 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 34 |
| 26 | wait |  | ok | waited 1500ms | 1501 |
| 27 | expect |  | ok | css=[data-server-dialog="uninstall"] is visible | 2 |
| 28 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 31 |
| 29 | wait css=[data-server-row="redis-cache"][data-server-state="remov… |  | ok | css=[data-server-row="redis-cache"][data-server-state="removed"] is visible | 2362 |
| 30 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 212 |
| 31 | wait css=[data-server-row="redis-queue"] |  | ok | css=[data-server-row="redis-queue"] is visible | 120 |
| 32 | click css=[data-server-row="redis-queue"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="detail"] | 39 |
| 33 | wait |  | ok | waited 1500ms | 1507 |
| 34 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 26 |
| 35 | wait |  | ok | waited 1500ms | 1507 |
| 36 | expect |  | ok | css=[data-server-dialog="uninstall"] is visible | 3 |
| 37 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 22 |
| 38 | wait css=[data-server-row="redis-queue"][data-server-state="remov… |  | ok | css=[data-server-row="redis-queue"][data-server-state="removed"] is visible | 4902 |
| 39 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 79 |
| 40 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 42 |
| 41 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 53 |
| 42 | wait |  | ok | waited 3000ms | 3004 |
| 43 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 14 |
| 44 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 52 |
| 45 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 207 |
| 46 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 45 |
| 47 | expect | AC-BGR-26 | ok | css=[data-step="database"][data-database-plan="install_server"] is visible | 110 |
| 48 | expect | AC-BGR-30 | ok | css=[data-redis-block][data-redis-plan="install"] is visible | 2 |
| 49 | click css=[data-database-action="install-server"] |  | ok | click css=[data-database-action="install-server"] | 36 |
| 50 | eval | AC-BGR-26 | ok | eval → pedido | 306 |
| 51 | expect | AC-BGR-21 | ok | "Pedido ao auxiliar de instalação" found 1× | 3 |
| 52 | reload |  | ok | reloaded | 78 |
| 53 | eval | AC-BGR-21, AC-BGR-26 | ok | eval → seguindo | 319 |
| 54 | expect | AC-BGR-21 | ok | css=[data-database-action="install-server"] is not visible | 25 |
| 55 | expect | AC-BGR-21 | ok | "Pedido ao auxiliar de instalação" found 1× | 3 |
| 56 | screenshot |  | ok | screenshot correction-reload-resume-step-56-correction-db-resumed.png | 135 |
| 57 | eval |  | ok | eval → done | 15086 |
| 58 | eval | AC-BGR-21, AC-BGR-26 | ok | eval → done | 2 |
| 59 | expect | AC-BGR-26 | ok | "Um banco novo será criado no PostgreSQL deste Play" found 1× | 1 |
| 60 | expect | AC-BGR-21 | ok | "instalado e no ar" found 1× | 4 |
| 61 | click css=[data-redis-action="install-server"] |  | ok | click css=[data-redis-action="install-server"] | 18 |
| 62 | eval | AC-BGR-30 | ok | eval → pedido | 303 |
| 63 | expect | AC-BGR-30 | ok | "Instalando o Redis cache neste Play" found 1× | 3 |
| 64 | reload |  | ok | reloaded | 79 |
| 65 | eval | AC-BGR-21, AC-BGR-30 | ok | eval → seguindo | 323 |
| 66 | expect | AC-BGR-30 | ok | css=[data-redis-action="install-server"] is not visible | 30 |
| 67 | screenshot |  | ok | screenshot correction-reload-resume-step-67-correction-redis-resumed.png | 138 |
| 68 | eval |  | ok | eval → managed | 17110 |
| 69 | eval |  | ok | eval → managed | 3 |
| 70 | eval | AC-BGR-30 | ok | eval → managed | 2 |
| 71 | expect | AC-BGR-26 | ok | "Um banco novo será criado no PostgreSQL deste Play" found 1× | 3 |
| 72 | expect | AC-BGR-26, AC-BGR-30 | ok | css=[data-database-action="next"][disabled] is not visible | 4 |
| 73 | screenshot |  | ok | screenshot correction-reload-resume-step-73-correction-step-ready.png | 79 |
| 74 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 40 |
| 75 | expect |  | ok | css=[data-step="auth-binding"] is visible | 105 |
| 76 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 45 |
| 77 | wait |  | ok | waited 4000ms | 4014 |
| 78 | expect |  | ok | "Revisão" found 2× | 3 |
| 79 | expect | AC-BGR-26 | ok | "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1× | 2 |
| 80 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 27 |
| 81 | wait | AC-BGR-26 | ok | "migration(s) aplicada(s)" appeared | 8522 |
| 82 | wait | AC-BGR-30 | ok | "Usuário Redis queue-probe criado, só com as chaves queue-probe:*" appeared | 4 |
| 83 | wait |  | ok | waited 20000ms | 20000 |
| 84 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 133 |
| 85 | wait |  | ok | waited 2000ms | 2011 |
| 86 | expect | AC-BGR-26 | ok | css=[data-app-database-card][data-kind="installed_server"] is visible | 25 |
| 87 | expect | AC-BGR-30 | ok | css=[data-app-redis-card][data-kind="managed"] is visible | 1 |
| 88 | screenshot |  | ok | screenshot correction-reload-resume-step-88-correction-app-page.png | 99 |

## Network: 200 requests, 157 failed

