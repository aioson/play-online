# Browser walkthrough — qa3-csrf-guard

- Verdict: **PASS** (4/4 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-csrf-guard.json (sha256 238af2eebbde)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-csrf-guard.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-07 | PASS | 2, 3 |  |

## Production-path smoke (derived)

- Entry: https://auth.127-0-0-1.sslip.io/auth/apps
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: "flow-deck" found 1×; eval → no-csrf=403; eval → bad-csrf=403
- Visible result: page shows "flow-deck"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/apps | 41 |
| 1 | expect |  | ok | "flow-deck" found 1× | 163 |
| 2 | eval | AC-ASE-07 | ok | eval → no-csrf=403 | 13 |
| 3 | eval | AC-ASE-07 | ok | eval → bad-csrf=403 | 8 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 403 ()
- [error] Failed to load resource: the server responded with a status of 403 ()

