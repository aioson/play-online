# Browser walkthrough — qa2-restart-unavailable

- Verdict: **PASS** (12/12 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa2-restart-unavailable.json (sha256 d9d3f3791bbc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa2-restart-unavailable.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-04 | PASS | 2, 3, 4, 5, 6, 7, 8, 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Reiniciar"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: (no post-action state check)
- Visible result: visible: role=heading[name="Auth"]; page shows "Ativo"; page shows "Reiniciar o serviço Auth"; page shows "Reinício indisponível"; page shows "reexecute o instalador"; hidden: text=A unit do Auth falhou ao reiniciar.; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 137 |
| 1 | expect |  | ok | role=heading[name="Auth"] is visible | 44 |
| 2 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 3 |
| 3 | click role=button[name="Reiniciar"] | AC-ASE-04 | ok | click role=button[name="Reiniciar"] | 55 |
| 4 | expect | AC-ASE-04 | ok | "Reiniciar o serviço Auth" found 1× | 2 |
| 5 | click role=button[name="Reiniciar o serviço"] | AC-ASE-04 | ok | click role=button[name="Reiniciar o serviço"] | 151 |
| 6 | expect | AC-ASE-04 | ok | "Reinício indisponível" found 1× | 3 |
| 7 | expect | AC-ASE-04 | ok | "reexecute o instalador" found 1× | 2 |
| 8 | expect | AC-ASE-04 | ok | text=A unit do Auth falhou ao reiniciar. is not visible | 1 |
| 9 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 2 |
| 10 | snapshot |  | ok | aria snapshot: 51 lines | 14 |
| 11 | screenshot |  | ok | screenshot qa2-restart-unavailable-step-11-qa2-restart-unavailable.png | 97 |

## Network: 24 requests, 5 failed

