# Browser walkthrough — qa-porta-de-entrada

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/panel-login-config/qa-porta-de-entrada.json (sha256 c78834a80067)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/panel-login-config/qa-porta-de-entrada.json --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config`
- Artifacts: the folder holds this run only (2 file(s), 9 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PLC-03 | PASS | 0, 1, 2, 3 |  |
| AC-PLC-04 | PASS | 4, 5, 6 |  |
| AC-PLC-02 | PASS | 7, 8, 9, 10, 11, 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/dev-login
- Trigger: filled label=Email with "dono@simulacao.test"
- Real boundary: GET /dev-login -> 404: answered 404; POST https://play.127-0-0-1.sslip.io/login → 303
- State change: url is https://play.127-0-0-1.sslip.io/apps
- Visible result: page shows "Página não encontrada"; url contains "/\/login$/"; url contains "/\/login$/"; visible: role=button[name="Entrar"]; url contains "/\/apps$/"; url contains "/\/apps$/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-PLC-03 | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 146 |
| 1 | expect | AC-PLC-03 | ok | "Página não encontrada" found 1× | 22 |
| 2 | goto | AC-PLC-03 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 83 |
| 3 | expect | AC-PLC-03 | ok | url is https://play.127-0-0-1.sslip.io/login | 1 |
| 4 | goto | AC-PLC-04 | ok | navigated to https://play.127-0-0-1.sslip.io/ | 60 |
| 5 | expect | AC-PLC-04 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 6 | expect | AC-PLC-04 | ok | role=button[name="Entrar"] is visible | 22 |
| 7 | fill label=Email | AC-PLC-02 | ok | filled label=Email with "dono@simulacao.test" | 14 |
| 8 | fill label=Password | AC-PLC-02 | ok | filled label=Password with (masked) | 8 |
| 9 | click role=button[name="Entrar"] | AC-PLC-02 | ok | click role=button[name="Entrar"] | 156 |
| 10 | expect | AC-PLC-02 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 11 | reload | AC-PLC-02 | ok | reloaded | 118 |
| 12 | expect | AC-PLC-02 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 13 | snapshot |  | ok | aria snapshot: 55 lines (preview 30) | 37 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 87 requests, 7 failed

## Warnings

- step 2: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials
- step 4: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

