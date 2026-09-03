# Browser walkthrough — estados-e-acesso

- Verdict: **PASS** (26/26 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles/estados-e-acesso.json (sha256 2447dee2c64e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles/estados-e-acesso.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (3 file(s), 152 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-24 | PASS | 4, 5 |  |
| AC-PP-27 | PASS | 6, 7, 8, 9, 13, 14, 18 |  |
| AC-PP-26 | PASS | 16, 19, 20, 21 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Sair"]
- Real boundary: (no boundary step proven)
- State change: eval → ok; eval → true; eval → 0; eval → true; eval → true; eval → ok; eval → true; eval → true; url is https://play.127-0-0-1.sslip.io/login; eval → true; eval → ok
- Visible result: url contains "/apps"; visible: role=heading[name="flow-deck"][level=1]; visible: role=heading[name="flow-deck"][level=1]; url contains "/login"; url contains "/login"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 238 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | eval |  | ok | eval → ok | 21 |
| 3 | reload |  | ok | reloaded | 108 |
| 4 | eval | AC-PP-24 | ok | eval → true | 12 |
| 5 | eval | AC-PP-24 | ok | eval → 0 | 2 |
| 6 | eval | AC-PP-27 | ok | eval → true | 1 |
| 7 | goto | AC-PP-27 | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 423 |
| 8 | expect | AC-PP-27 | ok | role=heading[name="flow-deck"][level=1] is visible | 42 |
| 9 | eval | AC-PP-27 | ok | eval → true | 2 |
| 10 | screenshot |  | ok | screenshot estados-e-acesso-step-10-estados-aioson-tinta.png | 55 |
| 11 | eval |  | ok | eval → ok | 2 |
| 12 | reload |  | ok | reloaded | 97 |
| 13 | expect | AC-PP-27 | ok | role=heading[name="flow-deck"][level=1] is visible | 31 |
| 14 | eval | AC-PP-27 | ok | eval → true | 3 |
| 15 | screenshot |  | ok | screenshot estados-e-acesso-step-15-estados-solar-porcelana.png | 55 |
| 16 | click role=button[name="Sair"] | AC-PP-26 | ok | click role=button[name="Sair"] | 50 |
| 17 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/login | 223 |
| 18 | eval | AC-PP-27 | ok | eval → true | 1 |
| 19 | goto | AC-PP-26 | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 112 |
| 20 | expect | AC-PP-26 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 21 | eval | AC-PP-26 | ok | eval → true | 10 |
| 22 | screenshot |  | ok | screenshot estados-e-acesso-step-22-aparencia-sem-sessao.png | 31 |
| 23 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 97 |
| 24 | eval |  | ok | eval → ok | 11 |
| 25 | reload |  | ok | reloaded | 127 |

## Network: 148 requests, 30 failed

## Warnings

- step 19: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

