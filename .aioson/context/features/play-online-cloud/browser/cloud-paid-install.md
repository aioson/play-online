# Browser walkthrough — cloud-paid-install

- Verdict: **PASS** (27/27 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-install.json (sha256 795e2b3480a5)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-install.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-03 | PASS | 6 |  |
| AC-CLOUD-04 | PASS | 7 |  |
| AC-CLOUD-01 | PASS | 8, 13, 14, 24 |  |
| AC-CLOUD-02 | PASS | 25 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Assinatura deste app ativa" found 1×; role=link[name="Assine para instalar"] count = 0; url is https://play.127-0-0-1.sslip.io/install/wizard; "paid-deck" found 1×; "FLOW_DECK_BOARD_TITLE" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "status running" found 1×; role=button[name="Reinstalar versão atual"] is visible
- Visible result: page shows "Assinatura deste app ativa"; role=link[name="Assine para instalar"] = 0; url contains "/install/wizard"; page shows "paid-deck"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "status running"; visible: role=button[name="Reinstalar versão atual"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 139 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 35 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 6 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 36 |
| 4 | wait |  | ok | waited 8000ms | 8006 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 68 |
| 6 | expect | AC-CLOUD-03 | ok | "Assinatura deste app ativa" found 1× | 15 |
| 7 | expect role=link[name="Assine para instalar"] | AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] count = 0 | 6 |
| 8 | click role=button[name="Instalar"]>>last | AC-CLOUD-01 | ok | click role=button[name="Instalar"]>>last | 32 |
| 9 | wait |  | ok | waited 3000ms | 3008 |
| 10 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 11 | expect |  | ok | "paid-deck" found 1× | 2 |
| 12 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "paid-deck.127-0-0-1.sslip.io" | 7 |
| 13 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 32 |
| 14 | expect | AC-CLOUD-01 | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 115 |
| 15 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro pago" | 7 |
| 16 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 29 |
| 17 | expect |  | ok | css=[data-step="auth-binding"] is visible | 120 |
| 18 | click role=button[name="Criar vínculo"] |  | ok | click role=button[name="Criar vínculo"] | 28 |
| 19 | wait |  | ok | waited 4000ms | 4005 |
| 20 | expect |  | ok | "Revisão" found 2× | 2 |
| 21 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 25 |
| 22 | wait |  | ok | waited 45000ms | 45016 |
| 23 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/paid-deck | 75 |
| 24 | expect | AC-CLOUD-01 | ok | "status running" found 1× | 24 |
| 25 | expect | AC-CLOUD-02 | ok | role=button[name="Reinstalar versão atual"] is visible | 5 |
| 26 | screenshot |  | ok | screenshot cloud-paid-install-step-26-paid-instalado-assinatura-ativa.png | 40 |

## Network: 102 requests, 32 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

