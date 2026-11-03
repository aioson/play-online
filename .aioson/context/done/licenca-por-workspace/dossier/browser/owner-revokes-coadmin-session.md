# Browser walkthrough — owner-revokes-coadmin-session

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/owner-revokes-coadmin-session.json (sha256 af841fac8ff7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/owner-revokes-coadmin-session.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19222`
- Artifacts: the folder holds this run only (4 file(s), 183 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-14 | PASS | 2, 4, 5, 6, 8, 10, 11, 14, 15 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/settings
- Trigger: click css=[aria-label="Revogar a sessão de admin@simulacao.test"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: (no post-action state check)
- Visible result: page shows "Sessões do painel"; visible: css=[data-session-user="admin@simulacao.test"]; css=[data-session-user] = 2; page shows "admin@simulacao.test"; page shows "Não dá para desfazer"; hidden: css=[data-session-user="admin@simulacao.test"]; css=[data-session-user] = 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 236 |
| 1 | wait |  | ok | waited 3000ms | 3003 |
| 2 | expect | AC-LPW-14 | ok | "Sessões do painel" found 2× | 35 |
| 3 | snapshot |  | ok | aria snapshot: 115 lines (preview 80) | 30 |
| 4 | expect | AC-LPW-14 | ok | css=[data-session-user="admin@simulacao.test"] is visible | 4 |
| 5 | expect css=[data-session-user] | AC-LPW-14 | ok | css=[data-session-user] count = 2 | 2 |
| 6 | click css=[aria-label="Revogar a sessão de admin@simulacao.test"] | AC-LPW-14 | ok | click css=[aria-label="Revogar a sessão de admin@simulacao.test"] | 60 |
| 7 | wait |  | ok | waited 1000ms | 1008 |
| 8 | expect | AC-LPW-14 | ok | "admin@simulacao.test" found 3× | 4 |
| 9 | screenshot |  | ok | screenshot owner-revokes-coadmin-session-step-09-confirmacao-revogar-sessao.png | 124 |
| 10 | expect | AC-LPW-14 | ok | "Não dá para desfazer" found 1× | 3 |
| 11 | click css=[data-revoke-confirm] | AC-LPW-14 | ok | click css=[data-revoke-confirm] | 150 |
| 12 | wait |  | ok | waited 5000ms | 5012 |
| 13 | snapshot |  | ok | aria snapshot: 113 lines (preview 60) | 15 |
| 14 | expect | AC-LPW-14 | ok | css=[data-session-user="admin@simulacao.test"] is not visible | 2 |
| 15 | expect css=[data-session-user] | AC-LPW-14 | ok | css=[data-session-user] count = 1 | 2 |
| 16 | screenshot |  | ok | screenshot owner-revokes-coadmin-session-step-16-sessao-do-coadministrador-revogada.png | 88 |

## Network: 24 requests, 5 failed

