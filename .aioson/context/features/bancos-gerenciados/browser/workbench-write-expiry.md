# Browser walkthrough — workbench-write-expiry

- Verdict: **PASS** (21/21 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-expiry.json (sha256 6d8a941130ea)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-expiry.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-08 | PASS | 6, 15, 16 |  |
| AC-BGR-10 | PASS | 12, 16, 17, 18, 19 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: click css=[data-workbench-action="unlock"]
- Real boundary: (no boundary step proven)
- State change: eval → advanced; eval → false
- Visible result: css=[data-write-seal="protected"] contains "Protegido · só leitura"; css=[data-write-seal="unlocked"] contains "Escrita liberada"; css=[data-workbench-pending] contains "1 alteração pendente"; css=[data-write-seal="protected"] contains "Protegido · só leitura"; css=[data-toasts] contains "O prazo de escrita acabou: aioson_app_db_probe voltou ao protegido. As alterações pendentes foram descartadas."; hidden: css=[data-workbench-pending]; hidden: css=table[data-editable="true"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 238 |
| 1 | expect css=[data-write-seal="protected"] |  | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 314 |
| 2 | click css=[data-workbench-action="unlock"] |  | ok | click css=[data-workbench-action="unlock"] | 74 |
| 3 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_probe" | 146 |
| 4 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 12 |
| 5 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 47 |
| 6 | expect css=[data-write-seal="unlocked"] | AC-BGR-08 | ok | text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 125 |
| 7 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, text FROM notes ORDER BY id" | 14 |
| 8 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 63 |
| 9 | dblclick css=tbody tr:nth-child(1) td[data-col="text"] |  | ok | dblclick css=tbody tr:nth-child(1) td[data-col="text"] | 74 |
| 10 | fill css=[data-workbench-cell-input] |  | ok | filled css=[data-workbench-cell-input] with "nunca aplicada" | 13 |
| 11 | press css=[data-workbench-cell-input] |  | ok | pressed Enter on css=[data-workbench-cell-input] | 26 |
| 12 | expect css=[data-workbench-pending] | AC-BGR-10 | ok | text of css=[data-workbench-pending] (1): "1 alteração pendente em notes. Nada mudou no banco ainda.DescartarAplicar alterações" | 3 |
| 13 | eval |  | ok | eval → advanced | 1 |
| 14 | wait |  | ok | waited 2500ms | 2507 |
| 15 | expect css=[data-write-seal="protected"] | AC-BGR-08 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 4 |
| 16 | expect css=[data-toasts] | AC-BGR-08, AC-BGR-10 | ok | text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.O prazo de escrita acabou: aioson_app_db_probe voltou ao protegid…" | 3 |
| 17 | expect | AC-BGR-10 | ok | css=[data-workbench-pending] is not visible | 3 |
| 18 | expect | AC-BGR-10 | ok | css=table[data-editable="true"] is not visible | 2 |
| 19 | eval | AC-BGR-10 | ok | eval → false | 2 |
| 20 | screenshot |  | ok | screenshot workbench-write-expiry-step-20-write-expired.png | 119 |

## Network: 31 requests, 8 failed

