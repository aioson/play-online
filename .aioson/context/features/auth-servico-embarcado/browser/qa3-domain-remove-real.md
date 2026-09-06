# Browser walkthrough — qa3-domain-remove-real

- Verdict: **PASS** (27/27 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa3-domain-remove-real.json (sha256 f538aaafd09c)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa3-domain-remove-real.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 75 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-14 | PASS | 6, 7, 8, 10, 12, 13, 17, 19, 20, 22, 24, 25 |  |
| AC-ASE-10 | PASS | 25 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/domains/connect
- Trigger: filled label=IP público do VPS with "127.0.0.1"
- Real boundary: POST https://play.127-0-0-1.sslip.io/domains/connect → 200; POST https://play.127-0-0-1.sslip.io/domains → 200
- State change: role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] is visible; "Remover qa5.127-0-0-1.sslip.io?" found 1×; "a origem sai do vínculo do app flow-deck no Auth" found 3×; role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] is visible; text=qa5.127-0-0-1.sslip.io is not visible; text=qa5.127-0-0-1.sslip.io is not visible; text=qa5.127-0-0-1.sslip.io is not visible; "Ativo" found 1×
- Visible result: enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; hidden: text=origem não registrada no Auth; visible: role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"]; page shows "Remover qa5.127-0-0-1.sslip.io?"; page shows "a origem sai do vínculo do app flow-deck no Auth"; visible: role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"]; hidden: text=qa5.127-0-0-1.sslip.io; hidden: text=qa5.127-0-0-1.sslip.io; hidden: text=qa5.127-0-0-1.sslip.io; page shows "Ativo"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 467 |
| 1 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 69 |
| 2 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "qa5.127-0-0-1.sslip.io" | 17 |
| 3 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 13 |
| 4 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 42 |
| 5 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 338 |
| 6 | click role=button[name="Conectar domínio"] | AC-ASE-14 | ok | click role=button[name="Conectar domínio"] | 259 |
| 7 | expect | AC-ASE-14 | ok | "Domínio conectado" found 2× | 4 |
| 8 | expect | AC-ASE-14 | ok | text=origem não registrada no Auth is not visible | 2 |
| 9 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains | 80 |
| 10 | expect | AC-ASE-14 | ok | role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] is visible | 32 |
| 11 | click role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] |  | ok | click role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] | 52 |
| 12 | expect | AC-ASE-14 | ok | "Remover qa5.127-0-0-1.sslip.io?" found 1× | 3 |
| 13 | expect | AC-ASE-14 | ok | "a origem sai do vínculo do app flow-deck no Auth" found 3× | 2 |
| 14 | snapshot |  | ok | aria snapshot: 74 lines (preview 40) | 20 |
| 15 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 50 |
| 16 | reload |  | ok | reloaded | 75 |
| 17 | expect | AC-ASE-14 | ok | role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] is visible | 34 |
| 18 | click role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] |  | ok | click role=button[name="Remover o domínio qa5.127-0-0-1.sslip.io"] | 55 |
| 19 | click role=button[name="Remover domínio"] | AC-ASE-14 | ok | click role=button[name="Remover domínio"] | 136 |
| 20 | expect | AC-ASE-14 | ok | text=qa5.127-0-0-1.sslip.io is not visible | 5 |
| 21 | reload |  | ok | reloaded | 93 |
| 22 | expect | AC-ASE-14 | ok | text=qa5.127-0-0-1.sslip.io is not visible | 25 |
| 23 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 118 |
| 24 | expect | AC-ASE-14 | ok | text=qa5.127-0-0-1.sslip.io is not visible | 27 |
| 25 | expect | AC-ASE-10, AC-ASE-14 | ok | "Ativo" found 1× | 5 |
| 26 | screenshot |  | ok | screenshot qa3-domain-remove-real-step-26-qa3-after-remove.png | 134 |

## Network: 124 requests, 28 failed

