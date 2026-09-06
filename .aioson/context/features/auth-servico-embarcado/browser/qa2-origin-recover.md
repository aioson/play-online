# Browser walkthrough — qa2-origin-recover

- Verdict: **PASS** (10/10 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-recover.json (sha256 0a7cefa7b605)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-recover.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 76 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-15 | PASS | 1, 4, 6, 7 |  |
| AC-ASE-10 | PASS | 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/flow-deck
- Trigger: click role=button[name="Recuperar conexão"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: "Ativo" found 1×; text=Origem pendente is not visible
- Visible result: page shows "Origem pendente"; page shows "Ativo"; page shows "Ativo"; hidden: text=Origem pendente

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 187 |
| 1 | expect | AC-ASE-15 | ok | "Origem pendente" found 1× | 51 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 119 |
| 3 | expect |  | ok | "Ativo" found 2× | 27 |
| 4 | click role=button[name="Recuperar conexão"] | AC-ASE-15 | ok | click role=button[name="Recuperar conexão"] | 263 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 60 |
| 6 | expect | AC-ASE-10, AC-ASE-15 | ok | "Ativo" found 1× | 28 |
| 7 | expect | AC-ASE-15 | ok | text=Origem pendente is not visible | 3 |
| 8 | snapshot |  | ok | aria snapshot: 81 lines (preview 60) | 22 |
| 9 | screenshot |  | ok | screenshot qa2-origin-recover-step-09-qa2-origin-recover.png | 116 |

## Network: 75 requests, 17 failed

