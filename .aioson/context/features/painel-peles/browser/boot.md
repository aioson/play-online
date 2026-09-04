# Browser walkthrough — boot

- Verdict: **PASS** (25/25 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles/boot.json (sha256 0165c6b313e2)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles/boot.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (1 file(s), 44 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-02 | PASS | 5, 6 |  |
| AC-PP-03 | PASS | 7 |  |
| AC-PP-01 | PASS | 8 |  |
| AC-PP-11 | PASS | 9, 10 |  |
| AC-PP-16 | PASS | 11, 13 |  |
| AC-PP-13 | PASS | 14, 16, 20 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Tema claro"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps → 200
- State change: eval → limpo; eval → false; eval → aioson; eval → dark; eval → 232 186 82; eval → rgb(11, 10, 8); eval → true; eval → Inter; eval → light; eval → true; eval → light; eval → dark; eval → light; eval → dark
- Visible result: url contains "/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 213 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | eval |  | ok | eval → limpo | 11 |
| 3 | reload |  | ok | reloaded | 96 |
| 4 | eval |  | ok | eval → false | 9 |
| 5 | eval | AC-PP-02 | ok | eval → aioson | 2 |
| 6 | eval | AC-PP-02 | ok | eval → dark | 1 |
| 7 | eval | AC-PP-03 | ok | eval → 232 186 82 | 1 |
| 8 | eval | AC-PP-01 | ok | eval → rgb(11, 10, 8) | 1 |
| 9 | eval | AC-PP-11 | ok | eval → true | 2 |
| 10 | eval | AC-PP-11 | ok | eval → Inter | 1 |
| 11 | click role=button[name="Tema claro"] | AC-PP-16 | ok | click role=button[name="Tema claro"] | 174 |
| 12 | wait |  | ok | waited 2000ms | 2006 |
| 13 | eval | AC-PP-16 | ok | eval → light | 2 |
| 14 | eval | AC-PP-13 | ok | eval → true | 1 |
| 15 | reload |  | ok | reloaded | 46 |
| 16 | eval | AC-PP-13 | ok | eval → light | 8 |
| 17 | eval |  | ok | eval → dark | 2 |
| 18 | reload |  | ok | reloaded | 77 |
| 19 | wait |  | ok | waited 1500ms | 1502 |
| 20 | eval | AC-PP-13 | ok | eval → light | 2 |
| 21 | screenshot |  | ok | screenshot boot-step-21-boot-aparencia-resolvida.png | 39 |
| 22 | click role=button[name="Tema escuro"] |  | ok | click role=button[name="Tema escuro"] | 54 |
| 23 | wait |  | ok | waited 2000ms | 2014 |
| 24 | eval |  | ok | eval → dark | 1 |

## Network: 87 requests, 14 failed

