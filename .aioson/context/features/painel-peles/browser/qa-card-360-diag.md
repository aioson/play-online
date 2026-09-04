# Browser walkthrough — qa-card-360-diag

- Verdict: **PASS** (6/6 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-card-360-diag.json (sha256 6b9240855690)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-card-360-diag.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → {"radiogroups":[{"label":"Escolha a pele do painel","radios":8}]}; eval → [{"tag":"DIV","cls":"rounded-md border border-border bg-card p-4 shadow-sm","left":248,"w":266,"scrollW":264},{"tag":"DI…; eval → {"heading":"Aparência","text":"Aparência\n\nA pele e o tema deste painel. A escolha é sua e vale neste navegador.\n\nRes…
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 265 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 134 |
| 2 | eval |  | ok | eval → {"radiogroups":[{"label":"Escolha a pele do painel","radios":8}]} | 19 |
| 3 | eval |  | ok | eval → [{"tag":"DIV","cls":"rounded-md border border-border bg-card p-4 shadow-sm","left":248,"w":266,"scrollW":264},{"tag":"DI… | 3 |
| 4 | eval |  | ok | eval → {"heading":"Aparência","text":"Aparência\n\nA pele e o tema deste painel. A escolha é sua e vale neste navegador.\n\nRes… | 4 |
| 5 | screenshot |  | ok | screenshot qa-card-360-diag-step-05-qa-settings-360-full.png | 184 |

## Network: 43 requests, 6 failed

