# Browser walkthrough — cloud-entitlement-states-2

- Verdict: **PASS** (34/34 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-states-2.json (sha256 ea4efd7853ff)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-states-2.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-02 | PASS | 13, 14, 26, 27 |  |
| AC-CLOUD-01 | PASS | 33 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: eval → list; url is https://play.127-0-0-1.sslip.io/install/wizard; eval → identity_rejected; "Sua identidade não foi aceita ao baixar o build" found 1×; role=link[name="Entrar novamente"] is visible; eval → list; url is https://play.127-0-0-1.sslip.io/install/wizard; eval → dead; "O aioson.com está indisponível" found 1×; role=button[name="Tentar de novo"] is visible; eval → list; xpath=//a[@href='/apps/flow-deck'] count = 0
- Visible result: url contains "/install/wizard"; page shows "Sua identidade não foi aceita ao baixar o build"; visible: role=link[name="Entrar novamente"]; url contains "/install/wizard"; page shows "O aioson.com está indisponível"; visible: role=button[name="Tentar de novo"]; xpath=//a[@href='/apps/flow-deck'] = 0

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 169 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 36 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 50 |
| 4 | wait |  | ok | waited 8000ms | 8004 |
| 5 | eval |  | ok | eval → list | 13 |
| 6 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 65 |
| 7 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 62 |
| 8 | wait |  | ok | waited 3000ms | 3004 |
| 9 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 10 | eval |  | ok | eval → identity_rejected | 9 |
| 11 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 7 |
| 12 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 46 |
| 13 | expect | AC-CLOUD-02 | ok | "Sua identidade não foi aceita ao baixar o build" found 1× | 109 |
| 14 | expect | AC-CLOUD-02 | ok | role=link[name="Entrar novamente"] is visible | 3 |
| 15 | screenshot |  | ok | screenshot cloud-entitlement-states-2-step-15-estado-identidade-recusada.png | 35 |
| 16 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 34 |
| 17 | wait |  | ok | waited 3000ms | 3013 |
| 18 | eval |  | ok | eval → list | 9 |
| 19 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 48 |
| 20 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 62 |
| 21 | wait |  | ok | waited 3000ms | 3007 |
| 22 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 23 | eval |  | ok | eval → dead | 10 |
| 24 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 7 |
| 25 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 42 |
| 26 | expect | AC-CLOUD-02 | ok | "O aioson.com está indisponível" found 1× | 112 |
| 27 | expect | AC-CLOUD-02 | ok | role=button[name="Tentar de novo"] is visible | 2 |
| 28 | screenshot |  | ok | screenshot cloud-entitlement-states-2-step-28-estado-indisponivel.png | 34 |
| 29 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 35 |
| 30 | wait |  | ok | waited 3000ms | 3008 |
| 31 | eval |  | ok | eval → list | 1515 |
| 32 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 49 |
| 33 | expect xpath=//a[@href='/apps/flow-deck'] | AC-CLOUD-01 | ok | xpath=//a[@href='/apps/flow-deck'] count = 0 | 20 |

## Network: 114 requests, 23 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

