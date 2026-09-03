# Browser walkthrough — peles-passagem

- Verdict: **PASS** (66/66 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles/peles-passagem.json (sha256 f1857f80162d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles/peles-passagem.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (17 file(s), 778 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-09 | PASS | 7, 50 |  |
| AC-PP-12 | PASS | 8, 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps; eval → ok; eval → aioson/dark; eval → 8; eval → true; eval → 0; eval → 2; eval → ok; eval → 8; eval → ok; eval → 8; eval → ok; eval → ok; eval → ok; eval → true; eval → ok; eval → ok; eval → ok; eval → ok; eval → ok; eval → true; eval → ok; eval → ok; eval → true; eval → ok; eval → ok; eval → ok; eval → 8; role=heading[name="flow-deck"][level=1] is visible; eval → ok
- Visible result: url contains "/apps"; visible: role=heading[name="flow-deck"][level=1]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 211 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | eval |  | ok | eval → ok | 21 |
| 3 | reload |  | ok | reloaded | 93 |
| 4 | eval |  | ok | eval → aioson/dark | 10 |
| 5 | eval |  | ok | eval → 8 | 1 |
| 6 | screenshot |  | ok | screenshot peles-passagem-step-06-01-aioson-dark.png | 50 |
| 7 | eval | AC-PP-09 | ok | eval → true | 1 |
| 8 | eval | AC-PP-12 | ok | eval → 0 | 2 |
| 9 | eval | AC-PP-12 | ok | eval → 2 | 1 |
| 10 | eval |  | ok | eval → ok | 1 |
| 11 | reload |  | ok | reloaded | 58 |
| 12 | eval |  | ok | eval → 8 | 7 |
| 13 | screenshot |  | ok | screenshot peles-passagem-step-13-02-aioson-light.png | 45 |
| 14 | eval |  | ok | eval → ok | 1 |
| 15 | reload |  | ok | reloaded | 99 |
| 16 | eval |  | ok | eval → 8 | 8 |
| 17 | screenshot |  | ok | screenshot peles-passagem-step-17-03-grafite-dark.png | 42 |
| 18 | eval |  | ok | eval → ok | 1 |
| 19 | reload |  | ok | reloaded | 56 |
| 20 | screenshot |  | ok | screenshot peles-passagem-step-20-04-grafite-light.png | 59 |
| 21 | eval |  | ok | eval → ok | 2 |
| 22 | reload |  | ok | reloaded | 70 |
| 23 | screenshot |  | ok | screenshot peles-passagem-step-23-05-papel-dark.png | 42 |
| 24 | eval |  | ok | eval → ok | 3 |
| 25 | reload |  | ok | reloaded | 64 |
| 26 | eval |  | ok | eval → true | 7 |
| 27 | screenshot |  | ok | screenshot peles-passagem-step-27-06-papel-light.png | 42 |
| 28 | eval |  | ok | eval → ok | 1 |
| 29 | reload |  | ok | reloaded | 63 |
| 30 | screenshot |  | ok | screenshot peles-passagem-step-30-07-legado-dark.png | 57 |
| 31 | eval |  | ok | eval → ok | 4 |
| 32 | reload |  | ok | reloaded | 80 |
| 33 | screenshot |  | ok | screenshot peles-passagem-step-33-08-legado-light.png | 74 |
| 34 | eval |  | ok | eval → ok | 4 |
| 35 | reload |  | ok | reloaded | 104 |
| 36 | screenshot |  | ok | screenshot peles-passagem-step-36-09-forja-dark.png | 65 |
| 37 | eval |  | ok | eval → ok | 2 |
| 38 | reload |  | ok | reloaded | 53 |
| 39 | screenshot |  | ok | screenshot peles-passagem-step-39-10-forja-light.png | 62 |
| 40 | eval |  | ok | eval → ok | 2 |
| 41 | reload |  | ok | reloaded | 52 |
| 42 | eval |  | ok | eval → true | 10 |
| 43 | screenshot |  | ok | screenshot peles-passagem-step-43-11-aurora-dark.png | 50 |
| 44 | eval |  | ok | eval → ok | 1 |
| 45 | reload |  | ok | reloaded | 64 |
| 46 | screenshot |  | ok | screenshot peles-passagem-step-46-12-aurora-light.png | 63 |
| 47 | eval |  | ok | eval → ok | 12 |
| 48 | reload |  | ok | reloaded | 71 |
| 49 | screenshot |  | ok | screenshot peles-passagem-step-49-13-cobalto-dark.png | 55 |
| 50 | eval | AC-PP-09 | ok | eval → true | 3 |
| 51 | eval |  | ok | eval → ok | 1 |
| 52 | reload |  | ok | reloaded | 59 |
| 53 | screenshot |  | ok | screenshot peles-passagem-step-53-14-cobalto-light.png | 58 |
| 54 | eval |  | ok | eval → ok | 2 |
| 55 | reload |  | ok | reloaded | 62 |
| 56 | screenshot |  | ok | screenshot peles-passagem-step-56-15-solar-dark.png | 53 |
| 57 | eval |  | ok | eval → ok | 2 |
| 58 | reload |  | ok | reloaded | 67 |
| 59 | eval |  | ok | eval → 8 | 13 |
| 60 | screenshot |  | ok | screenshot peles-passagem-step-60-16-solar-light.png | 56 |
| 61 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 110 |
| 62 | expect |  | ok | role=heading[name="flow-deck"][level=1] is visible | 36 |
| 63 | screenshot |  | ok | screenshot peles-passagem-step-63-17-solar-light-detalhe.png | 62 |
| 64 | eval |  | ok | eval → ok | 3 |
| 65 | reload |  | ok | reloaded | 121 |

## Network: 200 requests, 90 failed

