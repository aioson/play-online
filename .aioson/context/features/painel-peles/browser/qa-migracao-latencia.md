# Browser walkthrough — qa-migracao-latencia

- Verdict: **PASS** (16/16 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-latencia.json (sha256 8820fe2ead22)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-latencia.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-14 | PASS | 5, 6, 7 |  |
| AC-PP-13 | PASS | 10, 11, 12 |  |
| AC-PP-02 | PASS | 15 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → armed; eval → dark; eval → {"attachedAfterLoadMs":15,"flipAfterLoadMs":77,"final":"light"}; eval → aioson_theme=light; eval → {"fetchesIn4s":0,"theme":"light"}; eval → set; eval → papel/dark; eval → {"mutations":[],"fetchesIn4s":0,"final":"papel/dark"}; eval → papel/dark; eval → clean; eval → {"mutations":["data-skin","data-theme","data-theme"],"fetchesIn4s":4,"final":"aioson/dark"}
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 233 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 157 |
| 2 | eval |  | ok | eval → armed | 21 |
| 3 | reload |  | ok | reloaded | 136 |
| 4 | eval |  | ok | eval → dark | 11 |
| 5 | eval | AC-PP-14 | ok | eval → {"attachedAfterLoadMs":15,"flipAfterLoadMs":77,"final":"light"} | 66 |
| 6 | eval | AC-PP-14 | ok | eval → aioson_theme=light | 11 |
| 7 | eval | AC-PP-14 | ok | eval → {"fetchesIn4s":0,"theme":"light"} | 4017 |
| 8 | eval |  | ok | eval → set | 1 |
| 9 | reload |  | ok | reloaded | 106 |
| 10 | eval | AC-PP-13 | ok | eval → papel/dark | 19 |
| 11 | eval | AC-PP-13 | ok | eval → {"mutations":[],"fetchesIn4s":0,"final":"papel/dark"} | 4013 |
| 12 | eval | AC-PP-13 | ok | eval → papel/dark | 5 |
| 13 | eval |  | ok | eval → clean | 2 |
| 14 | reload |  | ok | reloaded | 76 |
| 15 | eval | AC-PP-02 | ok | eval → {"mutations":["data-skin","data-theme","data-theme"],"fetchesIn4s":4,"final":"aioson/dark"} | 4017 |

## Network: 110 requests, 21 failed

