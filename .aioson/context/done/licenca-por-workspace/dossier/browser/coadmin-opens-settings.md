# Browser walkthrough — coadmin-opens-settings

- Verdict: **PASS** (20/20 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/coadmin-opens-settings.json (sha256 4d01856caeb9)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/coadmin-opens-settings.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19223`
- Artifacts: the folder holds this run only (2 file(s), 128 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-10 | PASS | 2, 4, 6, 10, 11, 12 |  |
| AC-LPW-11 | PASS | 13 |  |
| AC-LPW-14 | PASS | 14, 15, 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "admin@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303
- State change: eval → list; url is https://play.127-0-0-1.sslip.io/settings; eval → false; "Workspace vinculado" found 1×; "Hostname do VPS" found 1×; eval → false; css=[aria-label^="Revogar a sessão de"] is not visible; url is https://play.127-0-0-1.sslip.io/apps
- Visible result: url contains "/apps"; url contains "/settings"; page shows "Workspace vinculado"; page shows "Hostname do VPS"; hidden: css=[aria-label^="Revogar a sessão de"]; url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | eval |  | ok | eval → list | 25 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 232 |
| 2 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "admin@simulacao.test" | 67 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 17 |
| 4 | click role=button[name="Entrar"] | AC-LPW-10 | ok | click role=button[name="Entrar"] | 157 |
| 5 | wait |  | ok | waited 8000ms | 8008 |
| 6 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 7 | screenshot |  | ok | screenshot coadmin-opens-settings-step-07-coadministrador-no-painel.png | 74 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 150 |
| 9 | wait |  | ok | waited 3000ms | 3016 |
| 10 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/settings | 0 |
| 11 | eval | AC-LPW-10 | ok | eval → false | 3 |
| 12 | expect | AC-LPW-10 | ok | "Workspace vinculado" found 1× | 24 |
| 13 | expect | AC-LPW-11 | ok | "Hostname do VPS" found 1× | 3 |
| 14 | eval | AC-LPW-14 | ok | eval → false | 2 |
| 15 | expect | AC-LPW-14 | ok | css=[aria-label^="Revogar a sessão de"] is not visible | 5 |
| 16 | screenshot |  | ok | screenshot coadmin-opens-settings-step-16-coadministrador-em-configuracoes.png | 90 |
| 17 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 92 |
| 18 | wait |  | ok | waited 2500ms | 2502 |
| 19 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 75 requests, 17 failed

