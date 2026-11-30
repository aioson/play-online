# Browser walkthrough — dev-oauth-state

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/dev-oauth-state.json (sha256 5f90d637b109)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/dev-oauth-state.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 129 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click css=a[href="/api/github/connect"]
- Real boundary: GET https://play.127-0-0-1.sslip.io/api/github/connect → 307
- State change: "Repositórios de @qa-owner" found 1×; url is https://play.127-0-0-1.sslip.io/repository; "nenhuma conta foi alterada" found 1×; "Repositórios de @qa-owner" found 1×; eval → false
- Visible result: visible: css=a[href="/api/github/connect"]; url contains "/repository"; page shows "Conta GitHub @qa-owner conectada!"; page shows "Repositórios de @qa-owner"; url contains "/repository"; page shows "nenhuma conta foi alterada"; page shows "Repositórios de @qa-owner"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 206 |
| 1 | expect |  | ok | css=a[href="/api/github/connect"] is visible | 81 |
| 2 | click css=a[href="/api/github/connect"] |  | ok | click css=a[href="/api/github/connect"] | 217 |
| 3 | wait |  | ok | waited 4000ms | 4013 |
| 4 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/repository | 0 |
| 5 | expect |  | ok | "Conta GitHub @qa-owner conectada!" found 1× | 28 |
| 6 | reload |  | ok | reloaded | 84 |
| 7 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 46 |
| 8 | goto |  | ok | navigated to https://github.com/qa/attacker-link | 34 |
| 9 | click css=#go |  | ok | click css=#go | 161 |
| 10 | wait |  | ok | waited 3000ms | 3002 |
| 11 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/repository | 1 |
| 12 | expect |  | ok | "nenhuma conta foi alterada" found 1× | 25 |
| 13 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 76 |
| 14 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 48 |
| 15 | eval |  | ok | eval → false | 8 |
| 16 | screenshot |  | ok | screenshot dev-oauth-state-step-16-after-refused-link.png | 99 |

## Network: 145 requests, 33 failed

