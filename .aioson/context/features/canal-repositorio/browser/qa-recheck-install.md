# Browser walkthrough — qa-recheck-install

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-recheck-install.json (sha256 6a7da3f12ffe)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-recheck-install.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 65 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click role=button[name="Deploy"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/repository → 200
- State change: (no post-action state check)
- Visible result: page shows "Repositórios de @qa-owner"; url contains "/apps"; page shows "crp-probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 186 |
| 1 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 55 |
| 2 | click role=button[name="Deploy"] |  | ok | click role=button[name="Deploy"] | 1374 |
| 3 | wait |  | ok | waited 45000ms | 45013 |
| 4 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 5 | expect |  | ok | "crp-probe" found 1× | 4 |
| 6 | screenshot |  | ok | screenshot qa-recheck-install-step-06-installed.png | 83 |

## Network: 46 requests, 22 failed

