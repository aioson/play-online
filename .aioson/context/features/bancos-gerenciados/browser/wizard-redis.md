# Browser walkthrough — wizard-redis

- Verdict: **PASS** (82/82 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis.json (sha256 045ef40f361f)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (9 file(s), 708 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-30 | PASS | 13, 15, 19, 20, 21, 24, 25, 29, 30, 31, 32, 33, 34, 41, 44, 45, 46, 62, 65, 66, 68, 69, 71, 72 |  |
| AC-BGR-44 | PASS | 51, 52, 53, 54, 55, 56, 57 |  |
| AC-BGR-31 | PASS | 77, 78 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-catalog-slug="queue-probe"] button is visible; "Instalar queue-probe" found 1×; eval → true; css=[data-redis-block][data-redis-plan="install"] is visible; eval → done; eval → done; eval → ok; "Este app usa Redis, e o Redis cache e Redis fila ainda não está instalado neste Play" found 1×; css=[data-database-action="next"][disabled] is visible; "O Redis precisa estar instalado para continuar" found 1×; eval → pedido; "Instalando o Redis cache neste Play" found 1×; eval → managed; eval → managed; eval → managed; "O Play cria o usuário queue-probe nos servidores de cache e fila, restrito às chaves queue-probe:*" found 1×; text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX"; text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX"; text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX"; css=[data-database-action="next"][disabled] is not visible; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "usuário próprio nos servidores de cache e fila, prefixo queue-probe:" found 1×; "Criando o usuário Redis do app nos servidores de cache e fila" found 1×; eval → true; css=[data-app-redis-card][data-kind="managed"] is visible; text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…"; text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…"; text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…"; text of css=[data-app-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX"; css=[data-app-redis-action="workbench"] is visible; eval → true; eval → ok; eval → mascaradas; "redis":"ok" found 1×; "prefix":"queue-probe:" found 1×; eval → processado; eval → completed; "jobs concluídos" found 1×; "queue-probe:bull:jobs" found 1×; css=[data-uninstall-redis="managed"] is visible; text of css=[data-uninstall-redis] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…"; css=[data-uninstall-dialog] is not visible
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; page shows "Instalar queue-probe"; visible: css=[data-redis-block][data-redis-plan="install"]; page shows "Este app usa Redis, e o Redis cache e Redis fila ainda não está instalado neste Play"; visible: css=[data-database-action="next"][disabled]; page shows "O Redis precisa estar instalado para continuar"; page shows "Instalando o Redis cache neste Play"; page shows "O Play cria o usuário queue-probe nos servidores de cache e fila, restrito às chaves queue-probe:*"; css=[data-redis-variables] contains "PROJECT_CACHE_REDIS_URL"; css=[data-redis-variables] contains "PROJECT_QUEUE_REDIS_URL"; css=[data-redis-variables] contains "PROJECT_REDIS_KEY_PREFIX"; hidden: css=[data-database-action="next"][disabled]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "usuário próprio nos servidores de cache e fila, prefixo queue-probe:"; page shows "Criando o usuário Redis do app nos servidores de cache e fila"; visible: css=[data-app-redis-card][data-kind="managed"]; css=[data-app-redis-card] contains "queue-probe:*"; css=[data-app-redis-card] contains "queue-probe (ACL, só o prefixo)"; css=[data-app-redis-card] contains "na fila"; css=[data-app-redis-variables] contains "PROJECT_REDIS_KEY_PREFIX"; visible: css=[data-app-redis-action="workbench"]; page shows "redis":"ok"; page shows "prefix":"queue-probe:"; page shows "jobs concluídos"; page shows "queue-probe:bull:jobs"; visible: css=[data-uninstall-redis="managed"]; css=[data-uninstall-redis] contains "O Redis do app, prefixo queue-probe:, vai para um dump"; hidden: css=[data-uninstall-dialog]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 356 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 46 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 58 |
| 4 | wait |  | ok | waited 8000ms | 8015 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 113 |
| 6 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 30 |
| 7 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 33 |
| 8 | wait |  | ok | waited 3000ms | 3017 |
| 9 | expect |  | ok | "Instalar queue-probe" found 1× | 3 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 8 |
| 11 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 39 |
| 12 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 204 |
| 13 | eval | AC-BGR-30 | ok | eval → true | 3 |
| 14 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 36 |
| 15 | expect | AC-BGR-30 | ok | css=[data-redis-block][data-redis-plan="install"] is visible | 117 |
| 16 | eval |  | ok | eval → done | 23143 |
| 17 | eval |  | ok | eval → done | 1 |
| 18 | eval |  | ok | eval → ok | 1 |
| 19 | expect | AC-BGR-30 | ok | "Este app usa Redis, e o Redis cache e Redis fila ainda não está instalado neste Play" found 1× | 2 |
| 20 | expect | AC-BGR-30 | ok | css=[data-database-action="next"][disabled] is visible | 2 |
| 21 | expect | AC-BGR-30 | ok | "O Redis precisa estar instalado para continuar" found 1× | 1 |
| 22 | screenshot |  | ok | screenshot wizard-redis-step-22-wizard-redis-missing.png | 88 |
| 23 | click css=[data-redis-action="install-server"] |  | ok | click css=[data-redis-action="install-server"] | 27 |
| 24 | eval | AC-BGR-30 | ok | eval → pedido | 308 |
| 25 | expect | AC-BGR-30 | ok | "Instalando o Redis cache neste Play" found 1× | 2 |
| 26 | screenshot |  | ok | screenshot wizard-redis-step-26-wizard-redis-installing.png | 110 |
| 27 | eval |  | ok | eval → managed | 17090 |
| 28 | eval |  | ok | eval → managed | 1 |
| 29 | eval | AC-BGR-30 | ok | eval → managed | 1 |
| 30 | expect | AC-BGR-30 | ok | "O Play cria o usuário queue-probe nos servidores de cache e fila, restrito às chaves queue-probe:*" found 1× | 2 |
| 31 | expect css=[data-redis-variables] | AC-BGR-30 | ok | text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX" | 20 |
| 32 | expect css=[data-redis-variables] | AC-BGR-30 | ok | text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX" | 2 |
| 33 | expect css=[data-redis-variables] | AC-BGR-30 | ok | text of css=[data-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX" | 3 |
| 34 | expect | AC-BGR-30 | ok | css=[data-database-action="next"][disabled] is not visible | 1 |
| 35 | screenshot |  | ok | screenshot wizard-redis-step-35-wizard-redis-managed.png | 92 |
| 36 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 32 |
| 37 | expect |  | ok | css=[data-step="auth-binding"] is visible | 114 |
| 38 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 35 |
| 39 | wait |  | ok | waited 4000ms | 4004 |
| 40 | expect |  | ok | "Revisão" found 2× | 3 |
| 41 | expect | AC-BGR-30 | ok | "usuário próprio nos servidores de cache e fila, prefixo queue-probe:" found 1× | 1 |
| 42 | screenshot |  | ok | screenshot wizard-redis-step-42-wizard-redis-review.png | 92 |
| 43 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 35 |
| 44 | wait | AC-BGR-30 | ok | "Usuário Redis queue-probe criado, só com as chaves queue-probe:*" appeared | 8523 |
| 45 | expect | AC-BGR-30 | ok | "Criando o usuário Redis do app nos servidores de cache e fila" found 1× | 2 |
| 46 | eval | AC-BGR-30 | ok | eval → true | 2 |
| 47 | wait |  | ok | waited 25000ms | 25000 |
| 48 | screenshot |  | ok | screenshot wizard-redis-step-48-wizard-redis-install-stream.png | 83 |
| 49 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 143 |
| 50 | wait |  | ok | waited 2000ms | 2004 |
| 51 | expect | AC-BGR-44 | ok | css=[data-app-redis-card][data-kind="managed"] is visible | 20 |
| 52 | expect css=[data-app-redis-card] | AC-BGR-44 | ok | text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…" | 20 |
| 53 | expect css=[data-app-redis-card] | AC-BGR-44 | ok | text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…" | 2 |
| 54 | expect css=[data-app-redis-card] | AC-BGR-44 | ok | text of css=[data-app-redis-card] (1): "Redis do appcriado pelo PlayO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe…" | 1 |
| 55 | expect css=[data-app-redis-variables] | AC-BGR-44 | ok | text of css=[data-app-redis-variables] (1): "PROJECT_CACHE_REDIS_URLPROJECT_QUEUE_REDIS_URLREDIS_URLPROJECT_REDIS_KEY_PREFIX" | 2 |
| 56 | expect | AC-BGR-44 | ok | css=[data-app-redis-action="workbench"] is visible | 2 |
| 57 | eval | AC-BGR-44 | ok | eval → true | 1 |
| 58 | eval |  | ok | eval → ok | 1 |
| 59 | screenshot |  | ok | screenshot wizard-redis-step-59-wizard-redis-app-card.png | 86 |
| 60 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe/env | 82 |
| 61 | wait |  | ok | waited 2000ms | 2003 |
| 62 | eval | AC-BGR-30 | ok | eval → mascaradas | 3 |
| 63 | screenshot |  | ok | screenshot wizard-redis-step-63-wizard-redis-env-editor.png | 86 |
| 64 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 32 |
| 65 | expect | AC-BGR-30 | ok | "redis":"ok" found 1× | 21 |
| 66 | expect | AC-BGR-30 | ok | "prefix":"queue-probe:" found 1× | 1 |
| 67 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/ | 20 |
| 68 | eval | AC-BGR-30 | ok | eval → processado | 17 |
| 69 | eval | AC-BGR-30 | ok | eval → completed | 565 |
| 70 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/ | 18 |
| 71 | expect | AC-BGR-30 | ok | "jobs concluídos" found 1× | 20 |
| 72 | expect | AC-BGR-30 | ok | "queue-probe:bull:jobs" found 1× | 1 |
| 73 | screenshot |  | ok | screenshot wizard-redis-step-73-wizard-redis-app-home.png | 76 |
| 74 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 101 |
| 75 | wait |  | ok | waited 2000ms | 2011 |
| 76 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 53 |
| 77 | expect | AC-BGR-31 | ok | css=[data-uninstall-redis="managed"] is visible | 1 |
| 78 | expect css=[data-uninstall-redis] | AC-BGR-31 | ok | text of css=[data-uninstall-redis] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…" | 21 |
| 79 | screenshot |  | ok | screenshot wizard-redis-step-79-wizard-redis-uninstall-confirm.png | 89 |
| 80 | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()=… |  | ok | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()='Cancelar'] | 33 |
| 81 | expect |  | ok | css=[data-uninstall-dialog] is not visible | 2 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()
- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 200 requests, 94 failed

