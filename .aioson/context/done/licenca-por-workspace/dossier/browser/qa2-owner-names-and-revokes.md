# Browser walkthrough — qa2-owner-names-and-revokes

- Verdict: **PASS** (30/30 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-owner-names-and-revokes.json (sha256 af05669012c0)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-owner-names-and-revokes.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-14 | PASS | 9, 11, 12, 13, 14, 15, 16, 17, 19, 20, 22, 24, 27, 28 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/login → 303; POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → true; eval → true; eval → true; eval → 1; eval → 1; css=[data-session-user="admin@simulacao.test"] is not visible; eval → true
- Visible result: url contains "/apps"; url contains "/settings"; page shows "Sessões do painel"; visible: css=[data-session-user="admin@simulacao.test"]; page shows "admin@simulacao.test"; page shows "Não dá para desfazer"; hidden: css=[data-session-user="admin@simulacao.test"]; hidden: css=[data-session-user="admin@simulacao.test"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 237 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 69 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 153 |
| 4 | wait |  | ok | waited 8000ms | 8004 |
| 5 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 6 | click role=link[name="Configurações"] |  | ok | click role=link[name="Configurações"] | 57 |
| 7 | wait |  | ok | waited 4000ms | 4007 |
| 8 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/settings | 0 |
| 9 | expect | AC-LPW-14 | ok | "Sessões do painel" found 2× | 4 |
| 10 | snapshot |  | ok | aria snapshot: 116 lines (preview 90) | 22 |
| 11 | eval | AC-LPW-14 | ok | eval → true | 4 |
| 12 | expect | AC-LPW-14 | ok | css=[data-session-user="admin@simulacao.test"] is visible | 3 |
| 13 | eval | AC-LPW-14 | ok | eval → true | 1 |
| 14 | eval | AC-LPW-14 | ok | eval → true | 1 |
| 15 | eval | AC-LPW-14 | ok | eval → 1 | 2 |
| 16 | eval | AC-LPW-14 | ok | eval → 1 | 1 |
| 17 | click css=[aria-label="Revogar a sessão de admin@simulacao.test"] | AC-LPW-14 | ok | click css=[aria-label="Revogar a sessão de admin@simulacao.test"] | 46 |
| 18 | wait |  | ok | waited 1200ms | 1216 |
| 19 | expect | AC-LPW-14 | ok | "admin@simulacao.test" found 3× | 6 |
| 20 | expect | AC-LPW-14 | ok | "Não dá para desfazer" found 1× | 5 |
| 21 | screenshot |  | ok | screenshot qa2-owner-names-and-revokes-step-21-qa2-modal-de-revogacao.png | 103 |
| 22 | click css=[data-revoke-confirm] | AC-LPW-14 | ok | click css=[data-revoke-confirm] | 152 |
| 23 | wait |  | ok | waited 5000ms | 5005 |
| 24 | expect | AC-LPW-14 | ok | css=[data-session-user="admin@simulacao.test"] is not visible | 2 |
| 25 | reload |  | ok | reloaded | 115 |
| 26 | wait |  | ok | waited 3000ms | 3004 |
| 27 | expect | AC-LPW-14 | ok | css=[data-session-user="admin@simulacao.test"] is not visible | 29 |
| 28 | eval | AC-LPW-14 | ok | eval → true | 5 |
| 29 | screenshot |  | ok | screenshot qa2-owner-names-and-revokes-step-29-qa2-sessao-revogada.png | 101 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 50 requests, 9 failed

