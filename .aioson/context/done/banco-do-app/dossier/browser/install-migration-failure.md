# Browser walkthrough — install-migration-failure

- Verdict: **PASS** (25/25 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/install-migration-failure.json (sha256 818209bceaca)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/install-migration-failure.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 150 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-01 | PASS | 13 |  |
| AC-BDA-07 | PASS | 20, 21, 22 |  |
| AC-BDA-15 | PASS | 23 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: css=[data-catalog-slug="db-probe"] button is visible; css=[data-step="database"][data-database-plan="play_server"] is visible; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "20260911000003_broken" found 2×; eval → true
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; visible: css=[data-step="database"][data-database-plan="play_server"]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "20260911000003_broken"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 281 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 54 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 62 |
| 4 | wait |  | ok | waited 8000ms | 8001 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 72 |
| 6 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 36 |
| 7 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 50 |
| 8 | wait |  | ok | waited 3000ms | 3005 |
| 9 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 11 |
| 10 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 48 |
| 11 | wait |  | ok | "DB_PROBE_TITLE" appeared | 194 |
| 12 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 35 |
| 13 | expect | AC-BDA-01 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 121 |
| 14 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 41 |
| 15 | expect |  | ok | css=[data-step="auth-binding"] is visible | 112 |
| 16 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 154 |
| 17 | wait |  | ok | waited 4000ms | 4007 |
| 18 | expect |  | ok | "Revisão" found 2× | 3 |
| 19 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 30 |
| 20 | wait | AC-BDA-07 | ok | "Aplicando as migrations do app" appeared | 3377 |
| 21 | wait | AC-BDA-07 | ok | "Instalação falhou no step" appeared | 827 |
| 22 | expect | AC-BDA-07 | ok | "20260911000003_broken" found 2× | 4 |
| 23 | eval | AC-BDA-15 | ok | eval → true | 6 |
| 24 | screenshot |  | ok | screenshot install-migration-failure-step-24-install-failed.png | 106 |

## Network: 63 requests, 21 failed

