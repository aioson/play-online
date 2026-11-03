# Browser walkthrough — qa-create-database-final

- Verdict: **PASS** (26/26 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-create-database-final.json (sha256 9fbcf2e82f38)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-create-database-final.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1, 2, 21, 22 |  |
| AC-BDA-10 | PASS | 2, 3, 4, 5, 6, 8, 11, 15, 16, 18, 21, 23, 25 |  |
| AC-BDA-15 | PASS | 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="create"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → true; css=[data-app-database-card][data-kind="none"] is visible; eval → observing; eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…; text of css=[data-app-database-outcome="success"] (1): "Banco criado e migrations aplicadas"; eval → clean; css=[data-app-database-card][data-kind="play_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; css=[data-app-database-action="create"] is not visible; "database":"ok" found 1×
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; visible: css=[data-app-database-action="create"]; css=[data-app-database-dialog="create"] contains "Criar banco para db-probe?"; css=[data-app-database-dialog="create"] contains "Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia."; visible: css=[data-app-database-card][data-kind="none"]; css=[data-app-database-outcome="success"] contains "Banco criado e migrations aplicadas"; visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "aioson_app_db_probe"; hidden: css=[data-app-database-action="create"]; page shows "database":"ok"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 254 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="none"] is visible | 62 |
| 2 | expect | AC-BDA-09, AC-BDA-10 | ok | css=[data-app-database-action="create"] is visible | 7 |
| 3 | click css=[data-app-database-action="create"] | AC-BDA-10 | ok | click css=[data-app-database-action="create"] | 84 |
| 4 | eval | AC-BDA-10 | ok | eval → true | 7 |
| 5 | expect css=[data-app-database-dialog="create"] | AC-BDA-10 | ok | text of css=[data-app-database-dialog="create"] (1): "Criar banco para db-probe?Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinici…" | 41 |
| 6 | expect css=[data-app-database-dialog="create"] | AC-BDA-10 | ok | text of css=[data-app-database-dialog="create"] (1): "Criar banco para db-probe?Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinici…" | 5 |
| 7 | wait |  | ok | waited 700ms | 707 |
| 8 | click xpath=//*[@data-app-database-dialog='create']//button[normal… | AC-BDA-10 | ok | click xpath=//*[@data-app-database-dialog='create']//button[normalize-space()='Cancelar'] | 48 |
| 9 | wait css=[data-app-database-dialog="create"] |  | ok | css=[data-app-database-dialog="create"] is hidden | 5 |
| 10 | reload |  | ok | reloaded | 114 |
| 11 | expect | AC-BDA-10 | ok | css=[data-app-database-card][data-kind="none"] is visible | 40 |
| 12 | click css=[data-app-database-action="create"] |  | ok | click css=[data-app-database-action="create"] | 73 |
| 13 | wait |  | ok | waited 700ms | 703 |
| 14 | eval |  | ok | eval → observing | 8 |
| 15 | click xpath=//button[@data-app-database-confirm='create'] | AC-BDA-10 | ok | click xpath=//button[@data-app-database-confirm='create'] | 1891 |
| 16 | eval | AC-BDA-10 | ok | eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app… | 10 |
| 17 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 12 |
| 18 | expect css=[data-app-database-outcome="success"] | AC-BDA-10 | ok | text of css=[data-app-database-outcome="success"] (1): "Banco criado e migrations aplicadas" | 35 |
| 19 | eval | AC-BDA-15 | ok | eval → clean | 3 |
| 20 | reload |  | ok | reloaded | 138 |
| 21 | expect | AC-BDA-09, AC-BDA-10 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 47 |
| 22 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 36 |
| 23 | expect | AC-BDA-10 | ok | css=[data-app-database-action="create"] is not visible | 3 |
| 24 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 112 |
| 25 | expect | AC-BDA-10 | ok | "database":"ok" found 1× | 30 |

## Network: 72 requests, 13 failed

