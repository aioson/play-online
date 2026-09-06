# Browser walkthrough — qa3-handoff-storage

- Verdict: **PASS** (3/3 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-storage.json (sha256 e2e6f40f3ae6)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-handoff-storage.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-09 | PASS | 1, 2 |  |

## Production-path smoke (derived)

- Entry: https://auth.127-0-0-1.sslip.io/auth/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → {"keys":["localStorage:theme(4)","localStorage:sso:binding-a(25)","localStorage:sso:binding-b(25)","cookie:aioson_locale…; eval → false
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/apps | 44 |
| 1 | eval | AC-ASE-09 | ok | eval → {"keys":["localStorage:theme(4)","localStorage:sso:binding-a(25)","localStorage:sso:binding-b(25)","cookie:aioson_locale… | 9 |
| 2 | eval | AC-ASE-09 | ok | eval → false | 3 |

