# Browser walkthrough — qa-hosted-tenant-independent

- Verdict: **PASS** (36/36 steps executed ok)
- Target: https://cliente.127-0-0-1.sslip.io:8443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/play-online-cloud/qa-hosted-tenant-independent.json (sha256 605c32531b9e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/qa-hosted-tenant-independent.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-10 | PASS | 0, 1, 4, 6, 7, 8, 9, 10, 29, 31, 32, 33 |  |
| AC-CLOUD-06 | PASS | 11, 12, 14, 16, 17 |  |
| AC-CLOUD-13 | PASS | 19, 21 |  |
| AC-CLOUD-07 | PASS | 23, 25, 26, 27 |  |
| AC-CLOUD-11 | PASS | 33 |  |

## Production-path smoke (derived)

- Entry: https://cliente.127-0-0-1.sslip.io:8443/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: GET /repository -> 200: answered 200; GET / -> 200: answered 200
- State change: "Canal indisponível nesta instalação" found 1×; "Religar o canal é uma operação de quem administra o VPS, fora do painel" found 1×; "apps gratuitos da sua conta em uso" found 1×; "Esta instalação responde atrás de uma borda gerenciada" found 1×; "CNAME" found 4×; "edge.127-0-0-1.sslip.io" found 2×; "flow-deck.cliente.127-0-0-1.sslip.io" found 1×; "Online" found 2×
- Visible result: page shows "Login"; url contains "/apps"; visible: role=link[name="Apps"][exact]; visible: role=link[name="Catálogo"][exact]; visible: role=link[name="Domínios"][exact]; visible: role=link[name="Configurações"][exact]; role=link[name="Repositório"][exact] = 0; page shows "Instalar do Catálogo"; page shows "Canal indisponível nesta instalação"; page shows "Religar o canal é uma operação de quem administra o VPS, fora do painel"; page shows "apps gratuitos da sua conta em uso"; page shows "Esta instalação responde atrás de uma borda gerenciada"; page shows "CNAME"; page shows "edge.127-0-0-1.sslip.io"; page shows "flow-deck.cliente.127-0-0-1.sslip.io"; page shows "Online"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-CLOUD-10 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/login | 195 |
| 1 | expect | AC-CLOUD-10 | ok | "Login" found 1× | 40 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 19 |
| 3 | fill role=textbox[name="Password"] |  | ok | filled role=textbox[name="Password"] with (masked) | 11 |
| 4 | click role=button[name="Entrar"] | AC-CLOUD-10 | ok | click role=button[name="Entrar"] | 51 |
| 5 | wait |  | ok | waited 8000ms | 8009 |
| 6 | expect | AC-CLOUD-10 | ok | url is https://cliente.127-0-0-1.sslip.io:8443/apps | 0 |
| 7 | expect | AC-CLOUD-10 | ok | role=link[name="Apps"][exact] is visible | 8 |
| 8 | expect | AC-CLOUD-10 | ok | role=link[name="Catálogo"][exact] is visible | 3 |
| 9 | expect | AC-CLOUD-10 | ok | role=link[name="Domínios"][exact] is visible | 3 |
| 10 | expect | AC-CLOUD-10 | ok | role=link[name="Configurações"][exact] is visible | 3 |
| 11 | expect role=link[name="Repositório"][exact] | AC-CLOUD-06 | ok | role=link[name="Repositório"][exact] count = 0 | 3 |
| 12 | expect | AC-CLOUD-06 | ok | "Instalar do Catálogo" found 2× | 5 |
| 13 | screenshot |  | ok | screenshot qa-hosted-tenant-independent-step-13-painel-do-tenant.png | 62 |
| 14 | goto | AC-CLOUD-06 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/repository | 100 |
| 15 | wait |  | ok | waited 3000ms | 3010 |
| 16 | expect | AC-CLOUD-06 | ok | "Canal indisponível nesta instalação" found 1× | 32 |
| 17 | expect | AC-CLOUD-06 | ok | "Religar o canal é uma operação de quem administra o VPS, fora do painel" found 1× | 3 |
| 18 | screenshot |  | ok | screenshot qa-hosted-tenant-independent-step-18-canal-desligado.png | 88 |
| 19 | goto | AC-CLOUD-13 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/install | 104 |
| 20 | wait |  | ok | waited 4000ms | 4002 |
| 21 | expect | AC-CLOUD-13 | ok | "apps gratuitos da sua conta em uso" found 1× | 32 |
| 22 | screenshot |  | ok | screenshot qa-hosted-tenant-independent-step-22-quota-de-apps-free.png | 119 |
| 23 | goto | AC-CLOUD-07 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/domains/connect | 119 |
| 24 | wait |  | ok | waited 4000ms | 4008 |
| 25 | expect | AC-CLOUD-07 | ok | "Esta instalação responde atrás de uma borda gerenciada" found 1× | 33 |
| 26 | expect | AC-CLOUD-07 | ok | "CNAME" found 4× | 4 |
| 27 | expect | AC-CLOUD-07 | ok | "edge.127-0-0-1.sslip.io" found 2× | 4 |
| 28 | screenshot |  | ok | screenshot qa-hosted-tenant-independent-step-28-guia-de-dominio-com-borda.png | 107 |
| 29 | goto | AC-CLOUD-10 | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps | 110 |
| 30 | wait |  | ok | waited 3000ms | 3010 |
| 31 | expect | AC-CLOUD-10 | ok | "flow-deck.cliente.127-0-0-1.sslip.io" found 1× | 27 |
| 32 | expect | AC-CLOUD-10 | ok | "Online" found 2× | 4 |
| 33 | goto | AC-CLOUD-10, AC-CLOUD-11 | ok | navigated to https://flow-deck.cliente.127-0-0-1.sslip.io:8443/ | 191 |
| 34 | wait |  | ok | waited 3000ms | 3012 |
| 35 | screenshot |  | ok | screenshot qa-hosted-tenant-independent-step-35-app-do-tenant-servindo.png | 120 |

## Network: 119 requests, 24 failed

