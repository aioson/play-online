# Browser walkthrough — qa-repository-install-card

- Verdict: **PASS** (18/18 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-repository-install-card.json (sha256 407556c19b8d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-repository-install-card.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-09 | PASS | 3, 4, 5, 6, 7, 8 |  |
| AC-BDA-15 | PASS | 9 |  |
| AC-BDA-12 | PASS | 10, 11, 12, 13, 14, 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click css=[data-uninstall-open]
- Real boundary: (no boundary step proven)
- State change: eval → 200 0:{"a":"$@1","f":"","b":"gjSzdpOgdeXAhBXCtCU99"}
1:{"ok":true}
; eval → play-server; eval → clean; eval → true; css=[data-app-database-card][data-kind="play_server"] is visible
- Visible result: visible: css=[data-app-database-card][data-kind="play_server"]; css=[data-app-database-card] contains "Banco do app"; css=[data-app-database-card] contains "app_repo_probe"; css=[data-app-database-card] contains "servidor do Play"; hidden: css=[data-app-database-action="create"]; css=[data-uninstall-database="play_server"] contains "O banco app_repo_probe será apagado do servidor do Play, com todos os dados."; disabled: css=[data-uninstall-confirm]; visible: css=[data-app-database-card][data-kind="play_server"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 337 |
| 1 | eval |  | ok | eval → 200 0:{"a":"$@1","f":"","b":"gjSzdpOgdeXAhBXCtCU99"} 1:{"ok":true}  | 9341 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/repo-probe | 154 |
| 3 | expect | AC-BDA-09 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 74 |
| 4 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_repo…" | 40 |
| 5 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_repo…" | 5 |
| 6 | expect css=[data-app-database-card] | AC-BDA-09 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoapp_repo…" | 5 |
| 7 | eval | AC-BDA-09 | ok | eval → play-server | 4 |
| 8 | expect | AC-BDA-09 | ok | css=[data-app-database-action="create"] is not visible | 4 |
| 9 | eval | AC-BDA-15 | ok | eval → clean | 2 |
| 10 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 63 |
| 11 | eval | AC-BDA-12 | ok | eval → true | 3 |
| 12 | expect css=[data-uninstall-database="play_server"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="play_server"] (1): "O banco app_repo_probe será apagado do servidor do Play, com todos os dados." | 7 |
| 13 | expect | AC-BDA-12 | ok | css=[data-uninstall-confirm] is disabled | 7 |
| 14 | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()=… | AC-BDA-12 | ok | click xpath=//*[@data-uninstall-dialog]//button[normalize-space()='Cancelar'] | 54 |
| 15 | wait css=[data-uninstall-dialog] |  | ok | css=[data-uninstall-dialog] is hidden | 6 |
| 16 | reload |  | ok | reloaded | 126 |
| 17 | expect | AC-BDA-12 | ok | css=[data-app-database-card][data-kind="play_server"] is visible | 40 |

## Network: 68 requests, 10 failed

