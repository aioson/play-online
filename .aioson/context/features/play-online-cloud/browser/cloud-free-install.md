# Browser walkthrough — cloud-free-install

- Verdict: **PASS** (28/28 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-free-install.json (sha256 5fb9e98c86cf)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-free-install.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-04 | PASS | 5, 7, 19, 23, 26 |  |
| AC-CLOUD-01 | PASS | 11, 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Flow Deck" found 1×; url is https://play.127-0-0-1.sslip.io/install/wizard; "FLOW_DECK_BOARD_TITLE" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "status running" found 1×
- Visible result: page shows "Flow Deck"; url contains "/install/wizard"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "status running"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 144 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 38 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 51 |
| 4 | wait |  | ok | waited 8000ms | 8015 |
| 5 | goto | AC-CLOUD-04 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 70 |
| 6 | expect |  | ok | "Flow Deck" found 1× | 17 |
| 7 | click role=button[name="Instalar"]>>first | AC-CLOUD-04 | ok | click role=button[name="Instalar"]>>first | 43 |
| 8 | wait |  | ok | waited 3000ms | 3011 |
| 9 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 8 |
| 11 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 47 |
| 12 | expect | AC-CLOUD-01 | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 119 |
| 13 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro do time" | 17 |
| 14 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 47 |
| 15 | expect |  | ok | css=[data-step="auth-binding"] is visible | 107 |
| 16 | click role=button[name="Criar vínculo"] |  | ok | click role=button[name="Criar vínculo"] | 41 |
| 17 | wait |  | ok | waited 4000ms | 4004 |
| 18 | expect |  | ok | "Revisão" found 2× | 3 |
| 19 | click role=button[name="Instalar agora"] | AC-CLOUD-04 | ok | click role=button[name="Instalar agora"] | 26 |
| 20 | wait |  | ok | waited 45000ms | 45008 |
| 21 | screenshot |  | ok | screenshot cloud-free-install-step-21-instalacao-free.png | 40 |
| 22 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 73 |
| 23 | expect | AC-CLOUD-04 | ok | "status running" found 1× | 18 |
| 24 | snapshot |  | ok | aria snapshot: 79 lines | 18 |
| 25 | goto |  | ok | navigated to https://flow-deck.127-0-0-1.sslip.io/ | 350 |
| 26 | wait role=heading[name="Entrar no Flow Deck"] | AC-CLOUD-04 | ok | role=heading[name="Entrar no Flow Deck"] is visible | 66 |
| 27 | screenshot |  | ok | screenshot cloud-free-install-step-27-app-free-no-ar.png | 63 |

## Network: 103 requests, 31 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

