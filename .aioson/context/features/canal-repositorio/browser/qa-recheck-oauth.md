# Browser walkthrough — qa-recheck-oauth

- Verdict: **PASS** (23/23 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-recheck-oauth.json (sha256 d2330abd8cb8)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-recheck-oauth.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 129 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click css=a[href="/api/github/connect"]
- Real boundary: GET https://play.127-0-0-1.sslip.io/api/github/connect → 307
- State change: "Repositórios de @qa-owner" found 1×; url is https://play.127-0-0-1.sslip.io/repository; "nenhuma conta foi alterada" found 1×; "nenhuma conta foi alterada" found 1×; "Repositórios de @qa-owner" found 1×; eval → false
- Visible result: visible: css=a[href="/api/github/connect"]; url contains "/repository"; page shows "Conta GitHub @qa-owner conectada!"; page shows "Repositórios de @qa-owner"; url contains "/repository"; page shows "nenhuma conta foi alterada"; page shows "nenhuma conta foi alterada"; page shows "Repositórios de @qa-owner"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 217 |
| 1 | snapshot |  | ok | aria snapshot: 72 lines (preview 60) | 94 |
| 2 | expect |  | ok | css=a[href="/api/github/connect"] is visible | 5 |
| 3 | click css=a[href="/api/github/connect"] |  | ok | click css=a[href="/api/github/connect"] | 194 |
| 4 | wait |  | ok | waited 4000ms | 4014 |
| 5 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/repository | 0 |
| 6 | expect |  | ok | "Conta GitHub @qa-owner conectada!" found 1× | 25 |
| 7 | screenshot |  | ok | screenshot qa-recheck-oauth-step-07-connected.png | 82 |
| 8 | reload |  | ok | reloaded | 93 |
| 9 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 46 |
| 10 | goto |  | ok | navigated to https://github.com/qa/attacker-link | 31 |
| 11 | click css=#go |  | ok | click css=#go | 159 |
| 12 | wait |  | ok | waited 3000ms | 3005 |
| 13 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/repository | 0 |
| 14 | expect |  | ok | "nenhuma conta foi alterada" found 1× | 22 |
| 15 | goto |  | ok | navigated to https://github.com/qa/attacker-link | 30 |
| 16 | click css=#go |  | ok | click css=#go | 149 |
| 17 | wait |  | ok | waited 3000ms | 3015 |
| 18 | expect |  | ok | "nenhuma conta foi alterada" found 1× | 22 |
| 19 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 64 |
| 20 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 34 |
| 21 | eval |  | ok | eval → false | 4 |
| 22 | screenshot |  | ok | screenshot qa-recheck-oauth-step-22-after-refused-links.png | 114 |

## Network: 171 requests, 36 failed

