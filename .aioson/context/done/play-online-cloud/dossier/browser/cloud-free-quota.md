# Browser walkthrough — cloud-free-quota

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-quota.json (sha256 a759b5c2cf12)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-quota.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-13 | PASS | 5, 6, 8, 10, 11, 12, 13, 14 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "1 de 1 app gratuito da sua conta em uso" found 1×; "Free Deck" found 1×; url is https://play.127-0-0-1.sslip.io/install; "Limite de apps gratuitos atingido" found 1×; "nada foi baixado" found 1×; role=link[name="Remover um app gratuito"] is visible; role=link[name="Ver apps pagos no aioson.com"] is visible
- Visible result: page shows "1 de 1 app gratuito da sua conta em uso"; page shows "Free Deck"; url contains "/install"; page shows "Limite de apps gratuitos atingido"; page shows "nada foi baixado"; visible: role=link[name="Remover um app gratuito"]; visible: role=link[name="Ver apps pagos no aioson.com"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 3011 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 33 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 6 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 39 |
| 4 | wait |  | ok | waited 8000ms | 8000 |
| 5 | goto | AC-CLOUD-13 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 187 |
| 6 | expect | AC-CLOUD-13 | ok | "1 de 1 app gratuito da sua conta em uso" found 1× | 31 |
| 7 | expect |  | ok | "Free Deck" found 1× | 4 |
| 8 | click role=button[name="Instalar"]>>first | AC-CLOUD-13 | ok | click role=button[name="Instalar"]>>first | 64 |
| 9 | wait |  | ok | waited 3000ms | 3004 |
| 10 | expect | AC-CLOUD-13 | ok | url is https://play.127-0-0-1.sslip.io/install | 0 |
| 11 | expect | AC-CLOUD-13 | ok | "Limite de apps gratuitos atingido" found 1× | 4 |
| 12 | expect | AC-CLOUD-13 | ok | "nada foi baixado" found 1× | 3 |
| 13 | expect | AC-CLOUD-13 | ok | role=link[name="Remover um app gratuito"] is visible | 8 |
| 14 | expect | AC-CLOUD-13 | ok | role=link[name="Ver apps pagos no aioson.com"] is visible | 4 |
| 15 | screenshot |  | ok | screenshot cloud-free-quota-step-15-quota-excedida.png | 92 |
| 16 | snapshot |  | ok | aria snapshot: 70 lines | 25 |

## Network: 51 requests, 11 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

