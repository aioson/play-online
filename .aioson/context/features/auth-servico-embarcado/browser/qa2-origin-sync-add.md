# Browser walkthrough — qa2-origin-sync-add

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-sync-add.json (sha256 7c1736210a3b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa2-origin-sync-add.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 6, 7, 8, 11, 12 |  |
| AC-ASE-10 | PASS | 10, 11 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains/connect
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200
- State change: role=heading[name="Vínculo com o Auth"] is visible; "Ativo" found 1×; "qa2.127-0-0-1.sslip.io" found 1×
- Visible result: enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; hidden: text=origem não registrada no Auth; visible: role=heading[name="Vínculo com o Auth"]; page shows "Ativo"; page shows "qa2.127-0-0-1.sslip.io"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 182 |
| 1 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 55 |
| 2 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa2.127-0-0-1.sslip.io" | 14 |
| 3 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 15 |
| 4 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 43 |
| 5 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 326 |
| 6 | click role=button[name="Conectar domínio"] | AC-ASE-14 | ok | click role=button[name="Conectar domínio"] | 262 |
| 7 | expect | AC-ASE-14 | ok | "Domínio conectado" found 2× | 4 |
| 8 | expect | AC-ASE-14 | ok | text=origem não registrada no Auth is not visible | 2 |
| 9 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 99 |
| 10 | expect | AC-ASE-10 | ok | role=heading[name="Vínculo com o Auth"] is visible | 34 |
| 11 | expect | AC-ASE-10, AC-ASE-14 | ok | "Ativo" found 1× | 4 |
| 12 | expect | AC-ASE-14 | ok | "qa2.127-0-0-1.sslip.io" found 1× | 3 |
| 13 | snapshot |  | ok | aria snapshot: 81 lines (preview 60) | 21 |
| 14 | screenshot |  | ok | screenshot qa2-origin-sync-add-step-14-qa2-origin-sync-add.png | 111 |

## Network: 51 requests, 11 failed

