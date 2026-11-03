# Browser walkthrough — update-database

- Verdict: **PASS** (38/38 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/update-database.json (sha256 b6a430a66567)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/update-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 220 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-14 | PASS | 6, 7, 8, 10, 11, 12, 13, 15, 17, 24, 25, 27, 28, 31, 32, 33, 35, 36 |  |
| AC-BDA-10 | PASS | 18, 20, 21 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-app-database-card][data-kind="none"] is visible; "Instalada v0.1.0 · publicada v0.2.0." found 1×; "Atualizar db-probe para v0.2.0?" found 1×; css=[data-update-database-required] is visible; "Esta versão precisa de banco. Crie o banco do app primeiro." found 1×; eval → #banco-do-app; "Instalada v0.1.0 · publicada v0.2.0." found 1×; css=[data-app-database-card][data-kind="play_server"] is visible; "Você está na versão publicada (v0.2.0)." found 1×; css=[data-app-database-card][data-kind="play_server"] is visible
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; page shows "Instalada v0.1.0 · publicada v0.2.0."; page shows "Atualizar db-probe para v0.2.0?"; visible: css=[data-update-database-required]; page shows "Esta versão precisa de banco. Crie o banco do app primeiro."; page shows "Instalada v0.1.0 · publicada v0.2.0."; visible: css=[data-app-database-card][data-kind="play_server"]; page shows "Você está na versão publicada (v0.2.0)."; visible: css=[data-app-database-card][data-kind="play_server"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 100 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 58 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 52 |
| 4 | wait |  | ok | waited 8000ms | 8013 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 98 |
| 6 | expect | AC-BDA-14 | ok | css=[data-app-database-card][data-kind="none"] is visible | 53 |
| 7 | expect | AC-BDA-14 | ok | "Instalada v0.1.0 · publicada v0.2.0." found 1× | 5 |
| 8 | click css=[data-update-open="update"] | AC-BDA-14 | ok | click css=[data-update-open="update"] | 46 |
| 9 | wait |  | ok | waited 800ms | 814 |
| 10 | expect | AC-BDA-14 | ok | "Atualizar db-probe para v0.2.0?" found 1× | 3 |
| 11 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 28 |
| 12 | expect | AC-BDA-14 | ok | css=[data-update-database-required] is visible | 111 |
| 13 | expect | AC-BDA-14 | ok | "Esta versão precisa de banco. Crie o banco do app primeiro." found 1× | 3 |
| 14 | screenshot |  | ok | screenshot update-database-step-14-database-required.png | 86 |
| 15 | eval | AC-BDA-14 | ok | eval → #banco-do-app | 3 |
| 16 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 79 |
| 17 | expect | AC-BDA-14 | ok | "Instalada v0.1.0 · publicada v0.2.0." found 1× | 35 |
| 18 | click css=[data-app-database-action="create"] | AC-BDA-10 | ok | click css=[data-app-database-action="create"] | 61 |
| 19 | wait |  | ok | waited 800ms | 808 |
| 20 | click xpath=//button[@data-app-database-confirm='create'] | AC-BDA-10 | ok | click xpath=//button[@data-app-database-confirm='create'] | 34 |
| 21 | wait | AC-BDA-10 | ok | "Banco criado e migrations aplicadas" appeared | 1841 |
| 22 | wait |  | ok | waited 3000ms | 3008 |
| 23 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 71 |
| 24 | expect | AC-BDA-14 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 28 |
| 25 | click css=[data-update-open="update"] | AC-BDA-14 | ok | click css=[data-update-open="update"] | 51 |
| 26 | wait |  | ok | waited 800ms | 811 |
| 27 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 19 |
| 28 | wait | AC-BDA-14 | ok | "Atualizado para v0.2.0." appeared | 4400 |
| 29 | screenshot |  | ok | screenshot update-database-step-29-updated.png | 83 |
| 30 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 73 |
| 31 | expect | AC-BDA-14 | ok | "Você está na versão publicada (v0.2.0)." found 1× | 31 |
| 32 | expect | AC-BDA-14 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 4 |
| 33 | click css=[data-update-open="reinstall"] | AC-BDA-14 | ok | click css=[data-update-open="reinstall"] | 32 |
| 34 | wait |  | ok | waited 800ms | 815 |
| 35 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 29 |
| 36 | wait | AC-BDA-14 | ok | "Atualizado para v0.2.0." appeared | 4397 |
| 37 | screenshot |  | ok | screenshot update-database-step-37-reinstalled.png | 85 |

## Network: 138 requests, 36 failed

