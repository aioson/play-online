# Browser walkthrough — qa-catalog-entitlement-independent

- Verdict: **PASS** (33/33 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/play-online-cloud/qa-catalog-entitlement-independent.json (sha256 873b9778a336)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/qa-catalog-entitlement-independent.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (8 file(s), 38 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-04 | PASS | 7, 9, 10, 11, 12, 13, 14, 15, 32 |  |
| AC-CLOUD-01 | PASS | 15 |  |
| AC-CLOUD-02 | PASS | 19, 21, 22, 25, 27 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:15080/__mode/list
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: GET /install -> 200: answered 200
- State change: role=article count = 3; "Flow Deck" found 1×; "Free Deck" found 1×; "Paid Deck" found 1×; "Grátis" found 2×; "Pago" found 1×; role=link[name="Assine para instalar"] is visible; "Sua identidade não foi aceita" found 1×; role=link[name="Entrar novamente"] is visible; "Catálogo indisponível" found 1×; role=article count = 3
- Visible result: url contains "/apps"; role=article = 3; page shows "Flow Deck"; page shows "Free Deck"; page shows "Paid Deck"; page shows "Grátis"; page shows "Pago"; visible: role=link[name="Assine para instalar"]; page shows "Sua identidade não foi aceita"; visible: role=link[name="Entrar novamente"]; page shows "Catálogo indisponível"; role=article = 3

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:15080/__mode/list | 44 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 194 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 53 |
| 3 | fill role=textbox[name="Password"] |  | ok | filled role=textbox[name="Password"] with (masked) | 8 |
| 4 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 60 |
| 5 | wait |  | ok | waited 8000ms | 8015 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 7 | goto | AC-CLOUD-04 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 95 |
| 8 | wait |  | ok | waited 4000ms | 4005 |
| 9 | expect role=article | AC-CLOUD-04 | ok | role=article count = 3 | 27 |
| 10 | expect | AC-CLOUD-04 | ok | "Flow Deck" found 1× | 4 |
| 11 | expect | AC-CLOUD-04 | ok | "Free Deck" found 1× | 2 |
| 12 | expect | AC-CLOUD-04 | ok | "Paid Deck" found 1× | 2 |
| 13 | expect | AC-CLOUD-04 | ok | "Grátis" found 2× | 2 |
| 14 | expect | AC-CLOUD-04 | ok | "Pago" found 1× | 4 |
| 15 | expect | AC-CLOUD-01, AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] is visible | 5 |
| 16 | snapshot |  | ok | aria snapshot: 65 lines | 15 |
| 17 | screenshot |  | ok | screenshot qa-catalog-entitlement-independent-step-17-catalogo-conta-gratuita.png | 97 |
| 18 | goto |  | ok | navigated to http://127.0.0.1:15080/__mode/identity_rejected | 45 |
| 19 | goto | AC-CLOUD-02 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 188 |
| 20 | wait |  | ok | waited 4000ms | 4008 |
| 21 | expect | AC-CLOUD-02 | ok | "Sua identidade não foi aceita" found 1× | 26 |
| 22 | expect | AC-CLOUD-02 | ok | role=link[name="Entrar novamente"] is visible | 5 |
| 23 | screenshot |  | ok | screenshot qa-catalog-entitlement-independent-step-23-catalogo-identidade-recusada.png | 87 |
| 24 | goto |  | ok | navigated to http://127.0.0.1:15080/__mode/dead | 44 |
| 25 | goto | AC-CLOUD-02 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 179 |
| 26 | wait |  | ok | waited 6000ms | 6006 |
| 27 | expect | AC-CLOUD-02 | ok | "Catálogo indisponível" found 1× | 26 |
| 28 | screenshot |  | ok | screenshot qa-catalog-entitlement-independent-step-28-catalogo-aioson-com-fora.png | 75 |
| 29 | goto |  | ok | navigated to http://127.0.0.1:15080/__mode/list | 47 |
| 30 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 207 |
| 31 | wait |  | ok | waited 4000ms | 4005 |
| 32 | expect role=article | AC-CLOUD-04 | ok | role=article count = 3 | 30 |

## Network: 120 requests, 27 failed

