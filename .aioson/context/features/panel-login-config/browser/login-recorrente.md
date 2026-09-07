# Browser walkthrough — login-recorrente

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/panel-login-config/login-recorrente.json (sha256 9afef607359d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/panel-login-config/login-recorrente.json --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PLC-03 | PASS | 0, 1 |  |
| AC-PLC-04 | PASS | 2, 3 |  |
| AC-PLC-02 | PASS | 6, 8 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/dev-login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Flow Deck" found 1×
- Visible result: page shows "Página não encontrada"; url contains "/login"; url contains "/apps"; page shows "Flow Deck"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-PLC-03 | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 137 |
| 1 | expect | AC-PLC-03 | ok | "Página não encontrada" found 1× | 20 |
| 2 | goto | AC-PLC-04 | ok | navigated to https://play.127-0-0-1.sslip.io/ | 84 |
| 3 | expect | AC-PLC-04 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 4 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 26 |
| 5 | fill label=Password |  | ok | filled label=Password with (masked) | 7 |
| 6 | click role=button[name="Entrar"] | AC-PLC-02 | ok | click role=button[name="Entrar"] | 42 |
| 7 | wait |  | ok | waited 8000ms | 8004 |
| 8 | expect | AC-PLC-02 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 9 | screenshot |  | ok | screenshot login-recorrente-step-09-login-real.png | 35 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 75 |
| 11 | expect |  | ok | "Flow Deck" found 1× | 25 |
| 12 | snapshot |  | ok | aria snapshot: 47 lines (preview 30) | 19 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 69 requests, 7 failed

## Warnings

- step 2: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

