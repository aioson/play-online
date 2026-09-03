# Browser walkthrough — navegacao-e-portal

- Verdict: **PASS** (24/24 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles/navegacao-e-portal.json (sha256 0bedaeb94f33)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles/navegacao-e-portal.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (2 file(s), 231 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-17 | PASS | 4, 5, 6, 7, 9, 11 |  |
| AC-PP-23 | PASS | 15, 16, 17, 18, 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=link[name="Configurações"]
- Real boundary: (no boundary step proven)
- State change: eval → ok; eval → Apps; eval → 1; eval → rgb(216, 137, 91); eval → 1/44x44; eval → Configurações; eval → ok; eval → cobalto; eval → false; eval → 232 186 82; eval → false; eval → rgb(11, 10, 8); eval → ok
- Visible result: url contains "/apps"; url contains "/settings"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 265 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | eval |  | ok | eval → ok | 12 |
| 3 | reload |  | ok | reloaded | 93 |
| 4 | eval | AC-PP-17 | ok | eval → Apps | 10 |
| 5 | eval | AC-PP-17 | ok | eval → 1 | 2 |
| 6 | eval | AC-PP-17 | ok | eval → rgb(216, 137, 91) | 1 |
| 7 | eval | AC-PP-17 | ok | eval → 1/44x44 | 4 |
| 8 | screenshot |  | ok | screenshot navegacao-e-portal-step-08-navegacao-marcada.png | 44 |
| 9 | click role=link[name="Configurações"] | AC-PP-17 | ok | click role=link[name="Configurações"] | 70 |
| 10 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/settings | 104 |
| 11 | eval | AC-PP-17 | ok | eval → Configurações | 1 |
| 12 | eval |  | ok | eval → ok | 1 |
| 13 | reload |  | ok | reloaded | 126 |
| 14 | eval |  | ok | eval → cobalto | 23 |
| 15 | goto | AC-PP-23 | ok | navigated to https://127-0-0-1.sslip.io/ | 165 |
| 16 | eval | AC-PP-23 | ok | eval → false | 7 |
| 17 | eval | AC-PP-23 | ok | eval → 232 186 82 | 1 |
| 18 | eval | AC-PP-23 | ok | eval → false | 2 |
| 19 | eval | AC-PP-23 | ok | eval → rgb(11, 10, 8) | 4 |
| 20 | screenshot |  | ok | screenshot navegacao-e-portal-step-20-portal-na-pele-aioson.png | 101 |
| 21 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 69 |
| 22 | eval |  | ok | eval → ok | 11 |
| 23 | reload |  | ok | reloaded | 111 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 403 ()

## Network: 119 requests, 18 failed

