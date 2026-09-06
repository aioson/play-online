# Browser walkthrough — qa2-restart-real

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa2-restart-real.json (sha256 555c532574a9)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa2-restart-real.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 53 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-04 | PASS | 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Reiniciar"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: (no post-action state check)
- Visible result: visible: role=heading[name="Auth"]; page shows "Ativo"; page shows "Reiniciar o serviço Auth"; hidden: text=Reiniciar o serviço Auth; page shows "Reiniciando…"; hidden: text=A unit do Auth falhou ao reiniciar.; hidden: text=Reinício indisponível; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 142 |
| 1 | expect |  | ok | role=heading[name="Auth"] is visible | 44 |
| 2 | expect |  | ok | "Ativo" found 1× | 5 |
| 3 | click role=button[name="Reiniciar"] | AC-ASE-04 | ok | click role=button[name="Reiniciar"] | 72 |
| 4 | expect | AC-ASE-04 | ok | "Reiniciar o serviço Auth" found 1× | 3 |
| 5 | click role=button[name="Cancelar"] | AC-ASE-04 | ok | click role=button[name="Cancelar"] | 38 |
| 6 | expect | AC-ASE-04 | ok | text=Reiniciar o serviço Auth is not visible | 3 |
| 7 | click role=button[name="Reiniciar"] | AC-ASE-04 | ok | click role=button[name="Reiniciar"] | 48 |
| 8 | click role=button[name="Reiniciar o serviço"] | AC-ASE-04 | ok | click role=button[name="Reiniciar o serviço"] | 1112 |
| 9 | expect | AC-ASE-04 | ok | "Reiniciando…" found 3× | 2 |
| 10 | expect | AC-ASE-04 | ok | text=A unit do Auth falhou ao reiniciar. is not visible | 2 |
| 11 | expect | AC-ASE-04 | ok | text=Reinício indisponível is not visible | 1 |
| 12 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 1969 |
| 13 | snapshot |  | ok | aria snapshot: 50 lines | 15 |
| 14 | screenshot |  | ok | screenshot qa2-restart-real-step-14-qa2-restart-real.png | 99 |

## Network: 25 requests, 5 failed

