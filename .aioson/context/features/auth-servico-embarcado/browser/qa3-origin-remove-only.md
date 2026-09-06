# Browser walkthrough — qa3-origin-remove-only

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-origin-remove-only.json (sha256 1a1a04f3b070)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-origin-remove-only.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 1, 3, 4, 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains
- Trigger: click role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains → 200
- State change: text=qa6.127-0-0-1.sslip.io is not visible
- Visible result: visible: role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"]; page shows "Remover qa6.127-0-0-1.sslip.io?"; hidden: text=qa6.127-0-0-1.sslip.io

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains | 184 |
| 1 | expect | AC-ASE-14 | ok | role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"] is visible | 58 |
| 2 | click role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"] |  | ok | click role=button[name="Remover o domínio qa6.127-0-0-1.sslip.io"] | 62 |
| 3 | expect | AC-ASE-14 | ok | "Remover qa6.127-0-0-1.sslip.io?" found 1× | 4 |
| 4 | click role=button[name="Remover domínio"] | AC-ASE-14 | ok | click role=button[name="Remover domínio"] | 156 |
| 5 | reload |  | ok | reloaded | 79 |
| 6 | expect | AC-ASE-14 | ok | text=qa6.127-0-0-1.sslip.io is not visible | 34 |

## Network: 47 requests, 6 failed

