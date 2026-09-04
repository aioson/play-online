# Browser walkthrough — qa-isolamento-acesso

- Verdict: **PASS** (21/21 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-isolamento-acesso.json (sha256 618f9deb7e96)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-isolamento-acesso.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (1 file(s), 187 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-26 | PASS | 1 |  |
| AC-PP-17 | PASS | 4, 5 |  |
| AC-PP-12 | PASS | 6 |  |
| AC-PP-11 | PASS | 7 |  |
| AC-PP-24 | PASS | 8 |  |
| AC-PP-29 | PASS | 15, 17 |  |
| AC-PP-23 | PASS | 16, 18, 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/login; url is https://play.127-0-0-1.sslip.io/apps; eval → Apps; eval → {"opacity":"1","visibility":"visible","display":"flex","w":44,"h":44}; eval → {"count":2,"names":["558ca1a6aa3cb55e-s.p.woff2","e4af272ccee01ff0-s.p.woff2"]}; eval → {"family":"Inter, \"Inter Fallback\", \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, sans-serif","ready":"loaded"}; eval → 1; eval → aioson_locale=pt-BR; eval → aioson_locale=pt-BR; eval → null/dark; eval → 0
- Visible result: url contains "/login"; url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 140 |
| 1 | expect | AC-PP-26 | ok | url is https://play.127-0-0-1.sslip.io/login | 1 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 102 |
| 3 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 4 | eval | AC-PP-17 | ok | eval → Apps | 8 |
| 5 | eval | AC-PP-17 | ok | eval → {"opacity":"1","visibility":"visible","display":"flex","w":44,"h":44} | 3 |
| 6 | eval | AC-PP-12 | ok | eval → {"count":2,"names":["558ca1a6aa3cb55e-s.p.woff2","e4af272ccee01ff0-s.p.woff2"]} | 1 |
| 7 | eval | AC-PP-11 | ok | eval → {"family":"Inter, \"Inter Fallback\", \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, sans-serif","ready":"loaded"} | 6 |
| 8 | eval | AC-PP-24 | ok | eval → 1 | 3 |
| 9 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 107 |
| 10 | wait |  | ok | network idle | 552 |
| 11 | wait |  | ok | network idle | 0 |
| 12 | reload |  | ok | reloaded | 59 |
| 13 | wait |  | ok | network idle | 545 |
| 14 | reload |  | ok | reloaded | 63 |
| 15 | eval | AC-PP-29 | ok | eval → aioson_locale=pt-BR | 8 |
| 16 | goto | AC-PP-23 | ok | navigated to https://127-0-0-1.sslip.io/ | 94 |
| 17 | eval | AC-PP-29 | ok | eval → aioson_locale=pt-BR | 7 |
| 18 | eval | AC-PP-23 | ok | eval → null/dark | 2 |
| 19 | eval | AC-PP-23 | ok | eval → 0 | 1 |
| 20 | screenshot |  | ok | screenshot qa-isolamento-acesso-step-20-qa-portal-aioson-fixo.png | 100 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 403 ()

## Network: 115 requests, 11 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

