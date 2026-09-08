# Browser walkthrough — cloud-hosted-tenant-first-app

- Verdict: **PASS** (35/35 steps executed ok)
- Target: https://cliente.127-0-0-1.sslip.io:8443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-tenant.json (sha256 75480a228802)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-tenant.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (37 file(s), 179 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-09 | PASS | 0, 1 |  |
| AC-CLOUD-10 | PASS | 4, 7, 8, 10, 11, 16, 23, 27, 28, 29 |  |
| AC-CLOUD-11 | PASS | 31, 32, 33 |  |

## Production-path smoke (derived)

- Entry: https://cliente.127-0-0-1.sslip.io:8443/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://cliente.127-0-0-1.sslip.io:8443/apps; role=link[name="Repositório"] count = 0; "Flow Deck" found 1×; url is https://cliente.127-0-0-1.sslip.io:8443/install/wizard; "FLOW_DECK_BOARD_TITLE" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "status running" found 1×; "CNAME" found 4×; "edge.127-0-0-1.sslip.io" found 2×
- Visible result: url contains "/login"; url contains "/apps"; role=link[name="Repositório"] = 0; page shows "Flow Deck"; url contains "/install/wizard"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "status running"; page shows "CNAME"; page shows "edge.127-0-0-1.sslip.io"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-CLOUD-09 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/ | 218 |
| 1 | expect | AC-CLOUD-09 | ok | url is https://cliente.127-0-0-1.sslip.io:8443/login | 0 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 57 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 4 | click role=button[name="Entrar"] | AC-CLOUD-10 | ok | click role=button[name="Entrar"] | 57 |
| 5 | wait |  | ok | waited 8000ms | 8006 |
| 6 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps | 80 |
| 7 | expect | AC-CLOUD-10 | ok | url is https://cliente.127-0-0-1.sslip.io:8443/apps | 0 |
| 8 | expect role=link[name="Repositório"] | AC-CLOUD-10 | ok | role=link[name="Repositório"] count = 0 | 34 |
| 9 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/install | 106 |
| 10 | expect | AC-CLOUD-10 | ok | "Flow Deck" found 1× | 30 |
| 11 | click role=button[name="Instalar"]>>first | AC-CLOUD-10 | ok | click role=button[name="Instalar"]>>first | 53 |
| 12 | wait |  | ok | waited 3000ms | 3008 |
| 13 | expect |  | ok | url is https://cliente.127-0-0-1.sslip.io:8443/install/wizard | 0 |
| 14 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.cliente.127-0-0-1.sslip.io" | 10 |
| 15 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 43 |
| 16 | expect | AC-CLOUD-10 | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 106 |
| 17 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro hospedado" | 10 |
| 18 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 33 |
| 19 | expect |  | ok | css=[data-step="auth-binding"] is visible | 111 |
| 20 | click role=button[name="Criar vínculo"] |  | ok | click role=button[name="Criar vínculo"] | 39 |
| 21 | wait |  | ok | waited 4000ms | 4002 |
| 22 | expect |  | ok | "Revisão" found 2× | 2 |
| 23 | click role=button[name="Instalar agora"] | AC-CLOUD-10 | ok | click role=button[name="Instalar agora"] | 31 |
| 24 | wait |  | ok | waited 60000ms | 60009 |
| 25 | screenshot |  | ok | screenshot cloud-hosted-tenant-first-app-step-25-tenant-instalacao.png | 88 |
| 26 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps/flow-deck | 104 |
| 27 | expect | AC-CLOUD-10 | ok | "status running" found 1× | 40 |
| 28 | goto | AC-CLOUD-10 | ok | navigated to https://flow-deck.cliente.127-0-0-1.sslip.io:8443/ | 74 |
| 29 | wait role=heading[name="Entrar no Flow Deck"] | AC-CLOUD-10 | ok | role=heading[name="Entrar no Flow Deck"] is visible | 67 |
| 30 | screenshot |  | ok | screenshot cloud-hosted-tenant-first-app-step-30-tenant-app-no-ar.png | 509 |
| 31 | goto | AC-CLOUD-11 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/domains/connect | 81 |
| 32 | expect | AC-CLOUD-11 | ok | "CNAME" found 4× | 26 |
| 33 | expect | AC-CLOUD-11 | ok | "edge.127-0-0-1.sslip.io" found 2× | 3 |
| 34 | screenshot |  | ok | screenshot cloud-hosted-tenant-first-app-step-34-tenant-dominio-cname.png | 120 |

## Network: 145 requests, 38 failed

## Warnings

- step 0: landed on a login wall (https://cliente.127-0-0-1.sslip.io:8443/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

