# Browser walkthrough — qa2-link-workspace-reaches-provider

- Verdict: **PASS** (22/22 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-link-workspace-reaches-provider.json (sha256 95ba2c54b532)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-link-workspace-reaches-provider.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-09 | PASS | 2, 3, 5, 7, 8, 10, 12, 15, 16, 17 |  |
| AC-LPW-11 | PASS | 4, 18, 19 |  |
| AC-LPW-10 | PASS | 20 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/settings
- Trigger: click role=link[name="Vincular um workspace"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/firstrun/workspace → 303
- State change: eval → /apps; "Workspace vinculado" found 1×; "Workspace local" found 1×; eval → false; eval → false; "Hostname do VPS" found 1×; "admin@simulacao.test" found 2×
- Visible result: page shows "Nenhum workspace vinculado"; visible: role=link[name="Vincular um workspace"]; page shows "Hostname do VPS"; url contains "/firstrun/workspace"; visible: role=radio[name=/Workspace local/]; page shows "Workspace vinculado"; page shows "Workspace local"; page shows "Hostname do VPS"; page shows "admin@simulacao.test"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 293 |
| 1 | wait |  | ok | waited 3000ms | 3008 |
| 2 | expect | AC-LPW-09 | ok | "Nenhum workspace vinculado" found 1× | 33 |
| 3 | expect | AC-LPW-09 | ok | role=link[name="Vincular um workspace"] is visible | 10 |
| 4 | expect | AC-LPW-11 | ok | "Hostname do VPS" found 1× | 3 |
| 5 | click role=link[name="Vincular um workspace"] | AC-LPW-09 | ok | click role=link[name="Vincular um workspace"] | 158 |
| 6 | wait |  | ok | waited 3000ms | 3006 |
| 7 | expect | AC-LPW-09 | ok | url is https://play.127-0-0-1.sslip.io/firstrun/workspace | 0 |
| 8 | expect | AC-LPW-09 | ok | role=radio[name=/Workspace local/] is visible | 26 |
| 9 | snapshot |  | ok | aria snapshot: 14 lines | 17 |
| 10 | click role=button[name="Vincular e continuar"] | AC-LPW-09 | ok | click role=button[name="Vincular e continuar"] | 254 |
| 11 | wait |  | ok | waited 6000ms | 6002 |
| 12 | eval | AC-LPW-09 | ok | eval → /apps | 7 |
| 13 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 119 |
| 14 | wait |  | ok | waited 3500ms | 3512 |
| 15 | expect | AC-LPW-09 | ok | "Workspace vinculado" found 1× | 27 |
| 16 | expect | AC-LPW-09 | ok | "Workspace local" found 1× | 4 |
| 17 | eval | AC-LPW-09 | ok | eval → false | 5 |
| 18 | eval | AC-LPW-11 | ok | eval → false | 2 |
| 19 | expect | AC-LPW-11 | ok | "Hostname do VPS" found 1× | 4 |
| 20 | expect | AC-LPW-10 | ok | "admin@simulacao.test" found 2× | 3 |
| 21 | screenshot |  | ok | screenshot qa2-link-workspace-reaches-provider-step-21-qa2-workspace-vinculado-e-hostname.png | 96 |

## Network: 74 requests, 17 failed

