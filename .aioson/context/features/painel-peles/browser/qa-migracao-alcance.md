# Browser walkthrough — qa-migracao-alcance

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-alcance.json (sha256 894084340f49)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-alcance.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=link[name="Configurações"]
- Real boundary: (no boundary step proven)
- State change: eval → armed; eval → {"theme":"light","cookie":"aioson_theme=light"}; eval → {"url":"/apps","theme":"light"}; eval → {"url":"/settings","theme":"light"}; eval → light
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 192 |
| 1 | eval |  | ok | eval → armed | 12 |
| 2 | reload |  | ok | reloaded | 99 |
| 3 | wait |  | ok | waited 1500ms | 1506 |
| 4 | eval |  | ok | eval → {"theme":"light","cookie":"aioson_theme=light"} | 3 |
| 5 | click role=link[name="Configurações"] |  | ok | click role=link[name="Configurações"] | 55 |
| 6 | wait |  | ok | network idle | 0 |
| 7 | eval |  | ok | eval → {"url":"/apps","theme":"light"} | 2 |
| 8 | click role=link[name="Apps"] |  | ok | click role=link[name="Apps"] | 88 |
| 9 | wait |  | ok | network idle | 1 |
| 10 | eval |  | ok | eval → {"url":"/settings","theme":"light"} | 2 |
| 11 | reload |  | ok | reloaded | 87 |
| 12 | eval |  | ok | eval → light | 8 |

## Network: 73 requests, 15 failed

