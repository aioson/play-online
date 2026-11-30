# Browser walkthrough — qa-recheck-accounts

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-recheck-accounts.json (sha256 6e13151432cc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-recheck-accounts.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click css=form:has(input[value="qa-attacker"]) button:not([title])
- Real boundary: POST https://play.127-0-0-1.sslip.io/repository → 303; POST https://play.127-0-0-1.sslip.io/repository → 303; POST https://play.127-0-0-1.sslip.io/repository → 303
- State change: eval → /repository; "Repositórios de @qa-attacker" found 1×; "Repositórios de @qa-owner" found 1×; eval → false; "Repositórios de @qa-owner" found 1×
- Visible result: page shows "Repositórios de @qa-attacker"; page shows "Repositórios de @qa-owner"; page shows "Repositórios de @qa-owner"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 173 |
| 1 | click css=form:has(input[value="qa-attacker"]) button:not([title]) |  | ok | click css=form:has(input[value="qa-attacker"]) button:not([title]) | 208 |
| 2 | wait |  | ok | waited 2500ms | 2505 |
| 3 | eval |  | ok | eval → /repository | 3 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 76 |
| 5 | expect |  | ok | "Repositórios de @qa-attacker" found 1× | 47 |
| 6 | click css=form:has(input[value="qa-owner"]) button:not([title]) |  | ok | click css=form:has(input[value="qa-owner"]) button:not([title]) | 142 |
| 7 | wait |  | ok | waited 2500ms | 2512 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 68 |
| 9 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 34 |
| 10 | click css=button[title="Desconectar @qa-attacker"] |  | ok | click css=button[title="Desconectar @qa-attacker"] | 153 |
| 11 | wait |  | ok | waited 2500ms | 2502 |
| 12 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 65 |
| 13 | eval |  | ok | eval → false | 11 |
| 14 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 30 |

## Network: 113 requests, 26 failed

