# Browser walkthrough — qa-migracao-tema

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-tema.json (sha256 0a4f1e04ea8a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-migracao-tema.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-14 | PASS | 5, 6, 8 |  |
| AC-PP-13 | PASS | 11, 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → armed; eval → dark; eval → light; eval → aioson_theme=light; eval → light; eval → set; eval → papel/dark; eval → papel/dark
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 253 |
| 1 | eval |  | ok | eval → armed | 14 |
| 2 | reload |  | ok | reloaded | 144 |
| 3 | eval |  | ok | eval → dark | 10 |
| 4 | wait |  | ok | waited 1200ms | 1204 |
| 5 | eval | AC-PP-14 | ok | eval → light | 1 |
| 6 | eval | AC-PP-14 | ok | eval → aioson_theme=light | 2 |
| 7 | reload |  | ok | reloaded | 52 |
| 8 | eval | AC-PP-14 | ok | eval → light | 8 |
| 9 | eval |  | ok | eval → set | 4 |
| 10 | reload |  | ok | reloaded | 130 |
| 11 | eval | AC-PP-13 | ok | eval → papel/dark | 5 |
| 12 | wait |  | ok | waited 1200ms | 1210 |
| 13 | eval | AC-PP-13 | ok | eval → papel/dark | 2 |

## Network: 90 requests, 21 failed

