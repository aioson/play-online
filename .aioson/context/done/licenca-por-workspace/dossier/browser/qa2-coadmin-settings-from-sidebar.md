# Browser walkthrough — qa2-coadmin-settings-from-sidebar

- Verdict: **PASS** (25/25 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-coadmin-settings-from-sidebar.json (sha256 c8d06b1ab601)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-coadmin-settings-from-sidebar.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19231`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-10 | PASS | 1, 3, 5, 7, 9, 10, 11, 12, 13, 14, 15, 16 |  |
| AC-LPW-11 | PASS | 17 |  |
| AC-LPW-14 | PASS | 18, 19, 20, 24 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "admin@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303
- State change: eval → /settings; eval → false; eval → false; url is https://play.127-0-0-1.sslip.io/apps
- Visible result: url contains "/apps"; url contains "/settings"; page shows "Instalação"; page shows "Aparência"; page shows "Contagens"; page shows "Runtime"; page shows "Workspace vinculado"; page shows "Hostname do VPS"; hidden: css=[data-session-user]; hidden: css=[aria-label^="Revogar a sessão de"]; url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 195 |
| 1 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "admin@simulacao.test" | 53 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] | AC-LPW-10 | ok | click role=button[name="Entrar"] | 370 |
| 4 | wait |  | ok | waited 8000ms | 7999 |
| 5 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 6 | snapshot |  | ok | aria snapshot: 55 lines | 18 |
| 7 | click role=link[name="Configurações"] | AC-LPW-10 | ok | click role=link[name="Configurações"] | 43 |
| 8 | wait |  | ok | waited 4000ms | 4002 |
| 9 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/settings | 1 |
| 10 | eval | AC-LPW-10 | ok | eval → /settings | 5 |
| 11 | eval | AC-LPW-10 | ok | eval → false | 2 |
| 12 | expect | AC-LPW-10 | ok | "Instalação" found 2× | 3 |
| 13 | expect | AC-LPW-10 | ok | "Aparência" found 1× | 3 |
| 14 | expect | AC-LPW-10 | ok | "Contagens" found 2× | 3 |
| 15 | expect | AC-LPW-10 | ok | "Runtime" found 2× | 4 |
| 16 | expect | AC-LPW-10 | ok | "Workspace vinculado" found 1× | 5 |
| 17 | expect | AC-LPW-11 | ok | "Hostname do VPS" found 1× | 3 |
| 18 | eval | AC-LPW-14 | ok | eval → false | 2 |
| 19 | expect | AC-LPW-14 | ok | css=[data-session-user] is not visible | 3 |
| 20 | expect | AC-LPW-14 | ok | css=[aria-label^="Revogar a sessão de"] is not visible | 3 |
| 21 | screenshot |  | ok | screenshot qa2-coadmin-settings-from-sidebar-step-21-qa2-coadministrador-em-configuracoes.png | 86 |
| 22 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 83 |
| 23 | wait |  | ok | waited 2500ms | 2507 |
| 24 | expect | AC-LPW-14 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |

## Network: 54 requests, 14 failed

