# Browser walkthrough — qa-update-refused-no-database

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-update-refused-no-database.json (sha256 709eaaf5fab2)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-update-refused-no-database.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1, 2, 3 |  |
| AC-BDA-10 | PASS | 3, 4 |  |
| AC-BDA-14 | PASS | 5, 6, 7, 8, 9, 11, 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-update-open="update"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/db-probe → 200
- State change: eval → 0; eval → #banco-do-app; "Instalada v0.1.0 · publicada v0.2.0." found 1×; css=[data-app-database-card][data-kind="none"] is visible
- Visible result: visible: css=[data-app-database-card][data-kind="none"]; css=[data-app-database-card] contains "Este app ainda não tem banco."; visible: css=[data-app-database-action="create"]; page shows "Instalada v0.1.0 · publicada v0.2.0."; css=[data-update-database-required] contains "Esta versão precisa de banco. Crie o banco do app primeiro."; page shows "Instalada v0.1.0 · publicada v0.2.0."; visible: css=[data-app-database-card][data-kind="none"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 174 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="none"] is visible | 48 |
| 2 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Este app aind…" | 31 |
| 3 | expect | AC-BDA-09, AC-BDA-10 | ok | css=[data-app-database-action="create"] is visible | 2 |
| 4 | eval | AC-BDA-10 | ok | eval → 0 | 2 |
| 5 | expect | AC-BDA-14 | ok | "Instalada v0.1.0 · publicada v0.2.0." found 1× | 4 |
| 6 | click css=[data-update-open="update"] | AC-BDA-14 | ok | click css=[data-update-open="update"] | 46 |
| 7 | click css=[data-update-confirm] | AC-BDA-14 | ok | click css=[data-update-confirm] | 158 |
| 8 | expect css=[data-update-database-required] | AC-BDA-14 | ok | text of css=[data-update-database-required] (1): "Esta versão precisa de banco. Crie o banco do app primeiro. Ir para o banco do app" | 5 |
| 9 | eval | AC-BDA-14 | ok | eval → #banco-do-app | 1 |
| 10 | reload |  | ok | reloaded | 91 |
| 11 | expect | AC-BDA-14 | ok | "Instalada v0.1.0 · publicada v0.2.0." found 1× | 41 |
| 12 | expect | AC-BDA-14 | ok | css=[data-app-database-card][data-kind="none"] is visible | 5 |

## Network: 48 requests, 8 failed

