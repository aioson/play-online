# Browser walkthrough — qa-create-database-failure

- Verdict: **PASS** (21/21 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-create-database-failure.json (sha256 da8ab8e5b260)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-create-database-failure.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 100 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-10 | PASS | 1, 2, 3, 4, 6, 9, 13, 14, 16, 19, 20 |  |
| AC-BDA-15 | PASS | 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="create"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → true; css=[data-app-database-card][data-kind="none"] is visible; eval → observing; eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…; text of css=[data-app-database-outcome="error"] (1): "A migration 20260911000003_broken falhou. prisma migrate deploy failed (exit=1) at 20260911000003_broken: Error: P3018

…"; eval → clean; css=[data-app-database-card][data-kind="none"] is visible; css=[data-app-database-action="create"] is visible
- Visible result: css=[data-app-database-dialog="create"] contains "Criar banco para db-probe?"; css=[data-app-database-dialog="create"] contains "Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia."; visible: css=[data-app-database-card][data-kind="none"]; css=[data-app-database-outcome="error"] contains "20260911000003_broken"; visible: css=[data-app-database-card][data-kind="none"]; visible: css=[data-app-database-action="create"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 176 |
| 1 | click css=[data-app-database-action="create"] | AC-BDA-10 | ok | click css=[data-app-database-action="create"] | 135 |
| 2 | eval | AC-BDA-10 | ok | eval → true | 7 |
| 3 | expect css=[data-app-database-dialog="create"] | AC-BDA-10 | ok | text of css=[data-app-database-dialog="create"] (1): "Criar banco para db-probe?Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinici…" | 28 |
| 4 | expect css=[data-app-database-dialog="create"] | AC-BDA-10 | ok | text of css=[data-app-database-dialog="create"] (1): "Criar banco para db-probe?Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinici…" | 4 |
| 5 | wait |  | ok | waited 700ms | 709 |
| 6 | click xpath=//*[@data-app-database-dialog='create']//button[normal… | AC-BDA-10 | ok | click xpath=//*[@data-app-database-dialog='create']//button[normalize-space()='Cancelar'] | 31 |
| 7 | wait css=[data-app-database-dialog="create"] |  | ok | css=[data-app-database-dialog="create"] is hidden | 7 |
| 8 | reload |  | ok | reloaded | 92 |
| 9 | expect | AC-BDA-10 | ok | css=[data-app-database-card][data-kind="none"] is visible | 51 |
| 10 | click css=[data-app-database-action="create"] |  | ok | click css=[data-app-database-action="create"] | 40 |
| 11 | wait |  | ok | waited 700ms | 701 |
| 12 | eval |  | ok | eval → observing | 6 |
| 13 | click xpath=//button[@data-app-database-confirm='create'] | AC-BDA-10 | ok | click xpath=//button[@data-app-database-confirm='create'] | 1021 |
| 14 | eval | AC-BDA-10 | ok | eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app… | 8 |
| 15 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 6 |
| 16 | expect css=[data-app-database-outcome="error"] | AC-BDA-10 | ok | text of css=[data-app-database-outcome="error"] (1): "A migration 20260911000003_broken falhou. prisma migrate deploy failed (exit=1) at 20260911000003_broken: Error: P3018  …" | 25 |
| 17 | eval | AC-BDA-15 | ok | eval → clean | 1 |
| 18 | reload |  | ok | reloaded | 87 |
| 19 | expect | AC-BDA-10 | ok | css=[data-app-database-card][data-kind="none"] is visible | 48 |
| 20 | expect | AC-BDA-10 | ok | css=[data-app-database-action="create"] is visible | 3 |

## Network: 70 requests, 8 failed

