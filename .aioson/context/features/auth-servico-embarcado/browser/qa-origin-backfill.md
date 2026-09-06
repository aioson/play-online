# Browser walkthrough — qa-origin-backfill

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa-origin-backfill.json (sha256 ddecae12b3f4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa-origin-backfill.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (2 file(s), 55 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 5, 10 |  |
| AC-ASE-15 | PASS | 5, 10 |  |
| AC-ASE-10 | PASS | 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/flow-deck
- Trigger: click role=button[name="Recuperar conexão"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 200
- State change: "Ativo" found 1×
- Visible result: visible: role=heading[name="Vínculo com o Auth"]; page shows "Identificador do vínculo"; page shows "loja.127.0.0.1.nip.io"; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 204 |
| 1 | expect |  | ok | role=heading[name="Vínculo com o Auth"] is visible | 50 |
| 2 | expect |  | ok | "Identificador do vínculo" found 1× | 7 |
| 3 | expect |  | ok | "loja.127.0.0.1.nip.io" found 1× | 4 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 110 |
| 5 | click role=button[name="Recuperar conexão"] | AC-ASE-14, AC-ASE-15 | ok | click role=button[name="Recuperar conexão"] | 297 |
| 6 | wait |  | ok | waited 6000ms | 6011 |
| 7 | screenshot |  | ok | screenshot qa-origin-backfill-step-07-qa-after-recover.png | 84 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 114 |
| 9 | snapshot |  | ok | aria snapshot: 80 lines (preview 60) | 47 |
| 10 | expect | AC-ASE-10, AC-ASE-14, AC-ASE-15 | ok | "Ativo" found 1× | 3 |

## Network: 73 requests, 15 failed

