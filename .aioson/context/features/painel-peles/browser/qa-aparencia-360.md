# Browser walkthrough — qa-aparencia-360

- Verdict: **PASS** (5/5 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-aparencia-360.json (sha256 cfc6117de3d9)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-aparencia-360.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → card right=514 w=266 vw=360 scrollW=264 childrenOverflowing=121; eval → controls=13 under44=[]
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 202 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 134 |
| 2 | eval |  | ok | eval → card right=514 w=266 vw=360 scrollW=264 childrenOverflowing=121 | 24 |
| 3 | eval |  | ok | eval → controls=13 under44=[] | 6 |
| 4 | screenshot |  | ok | screenshot qa-aparencia-360-step-04-qa-aparencia-card-360.png | 38 |

## Network: 43 requests, 3 failed

