# Browser walkthrough — restart-unavailable

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/restart-unavailable.json (sha256 d35950c7ae34)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/restart-unavailable.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 60 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-04 | PASS | 2, 3, 4, 5, 7, 8, 9, 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Reiniciar"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: (no post-action state check)
- Visible result: visible: role=heading[name="Auth"]; page shows "Ativo"; page shows "Reiniciar o serviço Auth"; page shows "Reinício indisponível"; page shows "reexecute o instalador"; hidden: text=A unit do Auth falhou ao reiniciar.; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 150 |
| 1 | expect |  | ok | role=heading[name="Auth"] is visible | 47 |
| 2 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 4 |
| 3 | click role=button[name="Reiniciar"] | AC-ASE-04 | ok | click role=button[name="Reiniciar"] | 47 |
| 4 | expect | AC-ASE-04 | ok | "Reiniciar o serviço Auth" found 1× | 2 |
| 5 | click role=button[name="Reiniciar o serviço"] | AC-ASE-04 | ok | click role=button[name="Reiniciar o serviço"] | 149 |
| 6 | wait |  | ok | waited 3000ms | 3001 |
| 7 | expect | AC-ASE-04 | ok | "Reinício indisponível" found 1× | 3 |
| 8 | expect | AC-ASE-04 | ok | "reexecute o instalador" found 1× | 2 |
| 9 | expect | AC-ASE-04 | ok | text=A unit do Auth falhou ao reiniciar. is not visible | 3 |
| 10 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 1 |
| 11 | snapshot |  | ok | aria snapshot: 51 lines | 17 |
| 12 | screenshot |  | ok | screenshot restart-unavailable-step-12-restart-unavailable.png | 66 |

## Network: 24 requests, 5 failed

