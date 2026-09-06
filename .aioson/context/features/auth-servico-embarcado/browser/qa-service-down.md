# Browser walkthrough — qa-service-down

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa-service-down.json (sha256 1c78040d5c2f)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa-service-down.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 120 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-02 | PASS | 0, 1, 2 |  |
| AC-ASE-03 | PASS | 3, 4 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: role=heading[name="Serviços"] is visible; "Parado" found 1×; "Sinais de atenção" found 1×; "O serviço Auth está fora do ar." found 1×
- Visible result: visible: role=heading[name="Serviços"]; page shows "Parado"; page shows "Sinais de atenção"; page shows "O serviço Auth está fora do ar."

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-ASE-02 | ok | navigated to https://play.127-0-0-1.sslip.io/services | 256 |
| 1 | expect | AC-ASE-02 | ok | role=heading[name="Serviços"] is visible | 67 |
| 2 | expect | AC-ASE-02 | ok | "Parado" found 1× | 9 |
| 3 | expect | AC-ASE-03 | ok | "Sinais de atenção" found 1× | 5 |
| 4 | expect | AC-ASE-03 | ok | "O serviço Auth está fora do ar." found 1× | 5 |
| 5 | snapshot |  | ok | aria snapshot: 53 lines | 25 |
| 6 | screenshot |  | ok | screenshot qa-service-down-step-06-qa-service-down.png | 112 |

## Network: 23 requests, 2 failed

