# Browser walkthrough — qa-install-migration-failure

- Verdict: **PASS** (19/19 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-install-migration-failure.json (sha256 e685f22c6a6c)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-install-migration-failure.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-07 | PASS | 13, 14, 15, 16, 17 |  |
| AC-BDA-15 | PASS | 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="db-probe"] button
- Real boundary: (no boundary step proven)
- State change: eval → clean
- Visible result: page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="play_server"]; visible: css=[data-step="auth-binding"]; page shows "novo, no servidor do Play (MariaDB)"; page shows "20260911000003_broken"; page shows "drop_app_database"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 199 |
| 1 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 98 |
| 2 | expect |  | ok | "Instalar db-probe" found 1× | 115 |
| 3 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 13 |
| 4 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 46 |
| 5 | wait |  | ok | "DB_PROBE_TITLE" appeared | 100 |
| 6 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 45 |
| 7 | expect |  | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 109 |
| 8 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 40 |
| 9 | expect |  | ok | css=[data-step="auth-binding"] is visible | 114 |
| 10 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 37 |
| 11 | expect |  | ok | "novo, no servidor do Play (MariaDB)" found 1× | 105 |
| 12 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 47 |
| 13 | wait | AC-BDA-07 | ok | "Banco aioson_app_db_probe criado (MariaDB)" appeared | 3382 |
| 14 | wait | AC-BDA-07 | ok | "Instalação falhou no step: prisma_migrate" appeared | 825 |
| 15 | expect | AC-BDA-07 | ok | "20260911000003_broken" found 2× | 3 |
| 16 | expect | AC-BDA-07 | ok | "drop_app_database" found 2× | 2 |
| 17 | eval | AC-BDA-07, AC-BDA-15 | ok | eval → clean | 5 |
| 18 | snapshot |  | ok | aria snapshot: 46 lines | 14 |

## Network: 34 requests, 13 failed

