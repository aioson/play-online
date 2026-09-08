# Browser walkthrough — hosted-play-first-app

- Verdict: **PASS** (60/60 steps executed ok)
- Target: https://cliente.127-0-0-1.sslip.io:8443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json (sha256 7c54841c03c9)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json --url=https://cliente.127-0-0-1.sslip.io:8443 --slug=play-online-cloud --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-09 | PASS | 0, 1, 12, 17, 52, 53 |  |
| AC-CLOUD-10 | PASS | 2, 4, 6, 7, 8, 9, 10, 11, 15, 16, 22, 23, 30, 33, 35, 37 |  |
| AC-CLOUD-11 | PASS | 35, 36, 39, 40, 41, 42, 43, 50 |  |
| AC-CLOUD-15 | PASS | 45, 46, 47, 48, 49, 50 |  |

## Production-path smoke (derived)

- Entry: https://cliente.127-0-0-1.sslip.io:8443/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Free Deck" found 1×; "apps gratuitos da sua conta em uso" found 1×; url is https://cliente.127-0-0-1.sslip.io:8443/install/wizard; "FLOW_DECK_BOARD_TITLE" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "status running" found 1×; eval → https:|free-deck.cliente.127-0-0-1.sslip.io; role=heading[name="Free Deck"] is visible; "Play não encontrado" found 1×; "Nenhum Play responde neste endereço" found 1×; eval → nao-vaza; eval → tls-ok|tls-recusado; "Este Play está suspenso" found 1×; "pagamento em atraso" found 1×; "Nenhum dado foi apagado" found 1×; role=textbox[name="Email"] count = 0; eval → dois-temas|nao-vaza; "status running" found 1×; xpath=//a[@href='/apps/free-deck'] count = 0
- Visible result: page shows "Login"; url contains "/apps"; visible: role=link[name="Apps"][exact]; visible: role=link[name="Catálogo"][exact]; visible: role=link[name="Domínios"][exact]; visible: role=link[name="Serviços"][exact]; visible: role=link[name="Configurações"][exact]; role=link[name="Repositório"][exact] = 0; page shows "Free Deck"; page shows "apps gratuitos da sua conta em uso"; url contains "/install/wizard"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "status running"; visible: role=heading[name="Free Deck"]; page shows "Play não encontrado"; page shows "Nenhum Play responde neste endereço"; page shows "Este Play está suspenso"; page shows "pagamento em atraso"; page shows "Nenhum dado foi apagado"; role=textbox[name="Email"] = 0; page shows "status running"; xpath=//a[@href='/apps/free-deck'] = 0

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-CLOUD-09 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/login | 164 |
| 1 | expect | AC-CLOUD-09 | ok | "Login" found 1× | 41 |
| 2 | fill role=textbox[name="Email"] | AC-CLOUD-10 | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 19 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 4 | click role=button[name="Entrar"] | AC-CLOUD-10 | ok | click role=button[name="Entrar"] | 57 |
| 5 | wait |  | ok | waited 8000ms | 8013 |
| 6 | expect | AC-CLOUD-10 | ok | url is https://cliente.127-0-0-1.sslip.io:8443/apps | 0 |
| 7 | expect | AC-CLOUD-10 | ok | role=link[name="Apps"][exact] is visible | 5 |
| 8 | expect | AC-CLOUD-10 | ok | role=link[name="Catálogo"][exact] is visible | 5 |
| 9 | expect | AC-CLOUD-10 | ok | role=link[name="Domínios"][exact] is visible | 4 |
| 10 | expect | AC-CLOUD-10 | ok | role=link[name="Serviços"][exact] is visible | 3 |
| 11 | expect | AC-CLOUD-10 | ok | role=link[name="Configurações"][exact] is visible | 3 |
| 12 | expect role=link[name="Repositório"][exact] | AC-CLOUD-09 | ok | role=link[name="Repositório"][exact] count = 0 | 3 |
| 13 | snapshot |  | ok | aria snapshot: 50 lines | 17 |
| 14 | screenshot |  | ok | screenshot hosted-play-first-app-step-14-painel-do-tenant.png | 94 |
| 15 | goto | AC-CLOUD-10 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/install | 116 |
| 16 | expect | AC-CLOUD-10 | ok | "Free Deck" found 1× | 34 |
| 17 | expect | AC-CLOUD-09 | ok | "apps gratuitos da sua conta em uso" found 1× | 3 |
| 18 | click role=button[name="Instalar"]>>nth=1 |  | ok | click role=button[name="Instalar"]>>nth=1 | 62 |
| 19 | wait |  | ok | waited 3000ms | 3002 |
| 20 | expect |  | ok | url is https://cliente.127-0-0-1.sslip.io:8443/install/wizard | 1 |
| 21 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "free-deck.cliente.127-0-0-1.sslip.io" | 9 |
| 22 | click role=button[name="Continuar"] | AC-CLOUD-10 | ok | click role=button[name="Continuar"] | 47 |
| 23 | expect | AC-CLOUD-10 | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 119 |
| 24 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro do cliente" | 9 |
| 25 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 36 |
| 26 | expect |  | ok | css=[data-step="auth-binding"] is visible | 113 |
| 27 | click role=button[name="Criar vínculo"] |  | ok | click role=button[name="Criar vínculo"] | 38 |
| 28 | wait |  | ok | waited 6000ms | 6004 |
| 29 | expect |  | ok | "Revisão" found 2× | 2 |
| 30 | click role=button[name="Instalar agora"] | AC-CLOUD-10 | ok | click role=button[name="Instalar agora"] | 27 |
| 31 | wait |  | ok | waited 60000ms | 60010 |
| 32 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps/free-deck | 103 |
| 33 | expect | AC-CLOUD-10 | ok | "status running" found 1× | 37 |
| 34 | screenshot |  | ok | screenshot hosted-play-first-app-step-34-app-free-no-tenant.png | 133 |
| 35 | goto | AC-CLOUD-10, AC-CLOUD-11 | ok | navigated to https://free-deck.cliente.127-0-0-1.sslip.io:8443/ | 49 |
| 36 | eval | AC-CLOUD-11 | ok | eval → https:\|free-deck.cliente.127-0-0-1.sslip.io | 8 |
| 37 | expect | AC-CLOUD-10 | ok | role=heading[name="Free Deck"] is visible | 28 |
| 38 | screenshot |  | ok | screenshot hosted-play-first-app-step-38-app-free-com-https.png | 86 |
| 39 | goto | AC-CLOUD-11 | ok | navigated to http://nao-existe-nenhum-tenant.127-0-0-1.sslip.io:8080/ | 50 |
| 40 | expect | AC-CLOUD-11 | ok | "Play não encontrado" found 1× | 59 |
| 41 | expect | AC-CLOUD-11 | ok | "Nenhum Play responde neste endereço" found 1× | 2 |
| 42 | eval | AC-CLOUD-11 | ok | eval → nao-vaza | 5 |
| 43 | eval | AC-CLOUD-11 | ok | eval → tls-ok\|tls-recusado | 353 |
| 44 | screenshot |  | ok | screenshot hosted-play-first-app-step-44-host-desconhecido.png | 98 |
| 45 | goto | AC-CLOUD-15 | ok | navigated to https://bloqueado.127-0-0-1.sslip.io:8443/ | 74 |
| 46 | expect | AC-CLOUD-15 | ok | "Este Play está suspenso" found 1× | 31 |
| 47 | expect | AC-CLOUD-15 | ok | "pagamento em atraso" found 1× | 2 |
| 48 | expect | AC-CLOUD-15 | ok | "Nenhum dado foi apagado" found 1× | 1 |
| 49 | expect role=textbox[name="Email"] | AC-CLOUD-15 | ok | role=textbox[name="Email"] count = 0 | 2 |
| 50 | eval | AC-CLOUD-11, AC-CLOUD-15 | ok | eval → dois-temas\|nao-vaza | 6 |
| 51 | screenshot |  | ok | screenshot hosted-play-first-app-step-51-play-suspenso.png | 88 |
| 52 | goto | AC-CLOUD-09 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps/free-deck | 197 |
| 53 | expect | AC-CLOUD-09 | ok | "status running" found 1× | 49 |
| 54 | click role=button[name="Desinstalar"] |  | ok | click role=button[name="Desinstalar"] | 73 |
| 55 | fill role=textbox[name="Digite free-deck para confirmar a desinst… |  | ok | filled role=textbox[name="Digite free-deck para confirmar a desinstalação"] with "free-deck" | 14 |
| 56 | click role=button[name="Desinstalar permanentemente"] |  | ok | click role=button[name="Desinstalar permanentemente"] | 41 |
| 57 | wait |  | ok | waited 25000ms | 25004 |
| 58 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps | 81 |
| 59 | expect xpath=//a[@href='/apps/free-deck'] |  | ok | xpath=//a[@href='/apps/free-deck'] count = 0 | 31 |

## Console: 5 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)
- [error] Failed to load resource: the server responded with a status of 503 ()
- [error] Failed to load resource: net::ERR_SSL_PROTOCOL_ERROR
- [error] Failed to load resource: the server responded with a status of 503 ()
- [error] Failed to load resource: the server responded with a status of 503 ()

## Network: 166 requests, 49 failed

