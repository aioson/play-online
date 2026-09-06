# Browser walkthrough — qa3-remove-recovered

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-remove-recovered.json (sha256 2a9ceb268bbc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-remove-recovered.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 1, 3, 4, 6, 8 |  |
| AC-ASE-10 | PASS | 8 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains
- Trigger: click role=button[name="Remover o domínio qa3.127-0-0-1.sslip.io"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains → 200
- State change: text=qa3.127-0-0-1.sslip.io is not visible; "Ativo" found 1×
- Visible result: visible: role=button[name="Remover o domínio qa3.127-0-0-1.sslip.io"]; page shows "Remover qa3.127-0-0-1.sslip.io?"; hidden: text=qa3.127-0-0-1.sslip.io; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains | 163 |
| 1 | expect | AC-ASE-14 | ok | role=button[name="Remover o domínio qa3.127-0-0-1.sslip.io"] is visible | 54 |
| 2 | click role=button[name="Remover o domínio qa3.127-0-0-1.sslip.io"] |  | ok | click role=button[name="Remover o domínio qa3.127-0-0-1.sslip.io"] | 49 |
| 3 | expect | AC-ASE-14 | ok | "Remover qa3.127-0-0-1.sslip.io?" found 1× | 3 |
| 4 | click role=button[name="Remover domínio"] | AC-ASE-14 | ok | click role=button[name="Remover domínio"] | 153 |
| 5 | reload |  | ok | reloaded | 59 |
| 6 | expect | AC-ASE-14 | ok | text=qa3.127-0-0-1.sslip.io is not visible | 28 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 109 |
| 8 | expect | AC-ASE-10, AC-ASE-14 | ok | "Ativo" found 1× | 27 |

## Network: 71 requests, 14 failed

