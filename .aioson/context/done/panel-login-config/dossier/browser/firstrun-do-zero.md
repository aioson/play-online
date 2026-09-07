# Browser walkthrough — firstrun-do-zero

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/panel-login-config/firstrun-do-zero.json (sha256 b28b3956d907)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/panel-login-config/firstrun-do-zero.json --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PLC-03 | PASS | 0, 1, 2 |  |
| AC-PLC-04 | PASS | 3, 4 |  |
| AC-PLC-02 | PASS | 8, 10, 12, 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/dev-login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps
- Visible result: url contains "/dev-login"; page shows "Página não encontrada"; url contains "/firstrun"; page shows "Cadastre seu Play Online"; url contains "/firstrun/workspace"; url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-PLC-03 | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 190 |
| 1 | expect | AC-PLC-03 | ok | url is https://play.127-0-0-1.sslip.io/dev-login | 1 |
| 2 | expect | AC-PLC-03 | ok | "Página não encontrada" found 1× | 25 |
| 3 | goto | AC-PLC-04 | ok | navigated to https://play.127-0-0-1.sslip.io/ | 98 |
| 4 | expect | AC-PLC-04 | ok | url is https://play.127-0-0-1.sslip.io/firstrun | 0 |
| 5 | expect |  | ok | "Cadastre seu Play Online" found 1× | 16 |
| 6 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 17 |
| 7 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 8 | click role=button[name="Entrar"] | AC-PLC-02 | ok | click role=button[name="Entrar"] | 48 |
| 9 | wait |  | ok | waited 8000ms | 8007 |
| 10 | expect | AC-PLC-02 | ok | url is https://play.127-0-0-1.sslip.io/firstrun/workspace | 0 |
| 11 | screenshot |  | ok | screenshot firstrun-do-zero-step-11-firstrun-claim.png | 46 |
| 12 | goto | AC-PLC-02 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 81 |
| 13 | expect | AC-PLC-02 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 14 | snapshot |  | ok | aria snapshot: 55 lines (preview 30) | 44 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 63 requests, 2 failed

