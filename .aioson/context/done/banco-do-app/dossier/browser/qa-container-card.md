# Browser walkthrough — qa-container-card

- Verdict: **PASS** (17/17 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-container-card.json (sha256 02d33d5ebd97)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-container-card.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 16 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/flow-deck
- Trigger: click css=[data-app-database-action="remove"]
- Real boundary: (no boundary step proven)
- State change: eval → clean; eval → true; css=[data-app-database-card][data-kind="container"] is visible
- Visible result: visible: css=[data-app-database-card][data-kind="container"]; css=[data-app-database-card] contains "app_flow_deck"; css=[data-app-database-card] contains "container gerenciado"; hidden: css=[data-app-database-action="create"]; css=[data-app-database-dialog="remove"] contains "Remover o banco app_flow_deck?"; css=[data-app-database-dialog="remove"] contains "DELETE flow-deck-db"; disabled: xpath=//button[@data-app-database-confirm='remove']; enabled: xpath=//button[@data-app-database-confirm='remove']; visible: css=[data-app-database-card][data-kind="container"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 226 |
| 1 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="container"] is visible | 59 |
| 2 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_flow…" | 32 |
| 3 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_flow…" | 5 |
| 4 | expect | AC-BDA-09 | ok | css=[data-app-database-action="create"] is not visible | 3 |
| 5 | eval | AC-BDA-09 | ok | eval → clean | 3 |
| 6 | click css=[data-app-database-action="remove"] | AC-BDA-09 | ok | click css=[data-app-database-action="remove"] | 69 |
| 7 | eval | AC-BDA-09 | ok | eval → true | 3 |
| 8 | expect css=[data-app-database-dialog="remove"] | AC-BDA-09 | ok | text of css=[data-app-database-dialog="remove"] (1): "Remover o banco app_flow_deck?O container e o volume são apagados com todos os dados. Esta ação não pode ser desfeita.Di…" | 5 |
| 9 | expect css=[data-app-database-dialog="remove"] | AC-BDA-09 | ok | text of css=[data-app-database-dialog="remove"] (1): "Remover o banco app_flow_deck?O container e o volume são apagados com todos os dados. Esta ação não pode ser desfeita.Di…" | 6 |
| 10 | expect | AC-BDA-09 | ok | xpath=//button[@data-app-database-confirm='remove'] is disabled | 4 |
| 11 | fill css=[data-app-database-dialog="remove"] input |  | ok | filled css=[data-app-database-dialog="remove"] input with "DELETE flow-deck-db" | 18 |
| 12 | expect | AC-BDA-09 | ok | xpath=//button[@data-app-database-confirm='remove'] is enabled | 3 |
| 13 | click xpath=//*[@data-app-database-dialog='remove']//button[normal… | AC-BDA-09 | ok | click xpath=//*[@data-app-database-dialog='remove']//button[normalize-space()='Cancelar'] | 60 |
| 14 | wait css=[data-app-database-dialog="remove"] |  | ok | css=[data-app-database-dialog="remove"] is hidden | 5 |
| 15 | reload |  | ok | reloaded | 103 |
| 16 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="container"] is visible | 37 |

## Network: 43 requests, 7 failed

