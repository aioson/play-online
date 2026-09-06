# Browser walkthrough — qa-restart-defect

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa-restart-defect.json (sha256 6a0eb918251a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa-restart-defect.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (2 file(s), 53 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-04 | PASS | 2, 3, 4, 5, 6, 7, 8 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Reiniciar"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: (no post-action state check)
- Visible result: page shows "Ativo"; page shows "Reiniciar o serviço Auth"; page shows "Reiniciando…"; hidden: text=A unit do Auth falhou ao reiniciar.; hidden: text=Reinício indisponível; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 154 |
| 1 | expect |  | ok | "Ativo" found 1× | 40 |
| 2 | click role=button[name="Reiniciar"] | AC-ASE-04 | ok | click role=button[name="Reiniciar"] | 46 |
| 3 | expect | AC-ASE-04 | ok | "Reiniciar o serviço Auth" found 1× | 3 |
| 4 | click role=button[name="Reiniciar o serviço"] | AC-ASE-04 | ok | click role=button[name="Reiniciar o serviço"] | 1135 |
| 5 | expect | AC-ASE-04 | ok | "Reiniciando…" found 3× | 5 |
| 6 | expect | AC-ASE-04 | ok | text=A unit do Auth falhou ao reiniciar. is not visible | 8 |
| 7 | expect | AC-ASE-04 | ok | text=Reinício indisponível is not visible | 2 |
| 8 | expect | AC-ASE-04 | ok | "Ativo" found 1× | 1974 |
| 9 | snapshot |  | ok | aria snapshot: 50 lines | 14 |
| 10 | screenshot |  | ok | screenshot qa-restart-defect-step-10-qa-restart-observed.png | 104 |

## Network: 25 requests, 5 failed

