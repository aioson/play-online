# Browser walkthrough — qa-create-database-success

- Verdict: **PASS** (19/19 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-create-database-success.json (sha256 2d01f5936d4d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-create-database-success.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-10 | PASS | 2, 5, 6, 8, 10, 12, 14 |  |
| AC-BDA-09 | PASS | 10, 11 |  |
| AC-BDA-14 | PASS | 16, 17, 18 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="create"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200; POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → observing; eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…; css=[data-app-database-card][data-kind="play_server"] is visible; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; css=[data-app-database-action="create"] is not visible; "database":"ok" found 1×
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; css=[data-app-database-outcome="success"] contains "Banco criado e migrations aplicadas"; visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "aioson_app_db_probe"; hidden: css=[data-app-database-action="create"]; page shows "database":"ok"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 173 |
| 1 | expect |  | ok | css=[data-app-database-card][data-kind="none"] is visible | 56 |
| 2 | click css=[data-app-database-action="create"] | AC-BDA-10 | ok | click css=[data-app-database-action="create"] | 69 |
| 3 | wait |  | ok | waited 700ms | 700 |
| 4 | eval |  | ok | eval → observing | 4 |
| 5 | click xpath=//button[@data-app-database-confirm='create'] | AC-BDA-10 | ok | click xpath=//button[@data-app-database-confirm='create'] | 1551 |
| 6 | eval | AC-BDA-10 | ok | eval → Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app… | 3 |
| 7 | wait css=[data-app-database-outcome] |  | ok | css=[data-app-database-outcome] is visible | 7 |
| 8 | expect css=[data-app-database-outcome="success"] | AC-BDA-10 | ok | text of css=[data-app-database-outcome="success"] (1): "Banco criado e migrations aplicadas" | 42 |
| 9 | reload |  | ok | reloaded | 88 |
| 10 | expect | AC-BDA-09, AC-BDA-10 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 39 |
| 11 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 30 |
| 12 | expect | AC-BDA-10 | ok | css=[data-app-database-action="create"] is not visible | 4 |
| 13 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io/api/health | 43 |
| 14 | expect | AC-BDA-10 | ok | "database":"ok" found 1× | 46 |
| 15 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 84 |
| 16 | click css=[data-update-open="update"] | AC-BDA-14 | ok | click css=[data-update-open="update"] | 95 |
| 17 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 3959 |
| 18 | wait | AC-BDA-14 | ok | "Atualizado para v0.2.0." appeared | 7 |

## Network: 76 requests, 12 failed

