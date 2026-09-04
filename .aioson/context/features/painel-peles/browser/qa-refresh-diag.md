# Browser walkthrough — qa-refresh-diag

- Verdict: **PASS** (5/5 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-refresh-diag.json (sha256 be354f09cc9d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-refresh-diag.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → clean; eval → {"mutations":[{"t":124,"a":"data-skin","old":"aioson","now":"aioson"},{"t":125,"a":"data-theme","old":"dark","now":"dark…
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 211 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 156 |
| 2 | eval |  | ok | eval → clean | 16 |
| 3 | reload |  | ok | reloaded | 107 |
| 4 | eval |  | ok | eval → {"mutations":[{"t":124,"a":"data-skin","old":"aioson","now":"aioson"},{"t":125,"a":"data-theme","old":"dark","now":"dark… | 10015 |

## Network: 64 requests, 6 failed

