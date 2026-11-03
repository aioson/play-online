# Browser walkthrough — qa-saved-queries

- Verdict: **PASS** (30/30 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-saved-queries.json (sha256 57cc84acc432)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-saved-queries.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-13 | PASS | 3, 4, 7, 8, 10, 14, 17, 18, 19, 21, 22, 25, 28 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT id, text FROM notes WHERE id <= 3"
- Real boundary: (no boundary step proven)
- State change: text of role=dialog (1): "Consultas salvas1 consulta · guardadas no banco do Playqa notas iniciaisaioson_app_db_probeSELECT id, text FROM notes WH…"; text of role=dialog (1): "Consultas salvas1 consulta · guardadas no banco do Playqa notas iniciaisaioson_app_db_probeSELECT id, text FROM notes WH…"; role=tab[name=/qa notas iniciais/][selected] is visible; "Nada executado ainda nesta aba" found 1×
- Visible result: visible: role=dialog; page shows "Dê um nome à consulta."; role=dialog contains "qa notas iniciais"; role=dialog contains "SELECT id, text FROM notes WHERE id <= 3"; visible: role=tab[name=/qa notas iniciais/][selected]; page shows "Nada executado ainda nesta aba"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 182 |
| 1 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 290 |
| 2 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT id, text FROM notes WHERE id <= 3" | 19 |
| 3 | click role=button[name="Salvar consulta"] | AC-BGR-13 | ok | click role=button[name="Salvar consulta"] | 61 |
| 4 | expect | AC-BGR-13 | ok | role=dialog is visible | 119 |
| 5 | wait |  | ok | waited 800ms | 802 |
| 6 | fill css=dialog[open] input[type=text] |  | ok | filled css=dialog[open] input[type=text] with "" | 24 |
| 7 | click css=dialog[open] button[type=submit] | AC-BGR-13 | ok | click css=dialog[open] button[type=submit] | 40 |
| 8 | expect | AC-BGR-13 | ok | "Dê um nome à consulta." found 1× | 4 |
| 9 | fill css=dialog[open] input[type=text] |  | ok | filled css=dialog[open] input[type=text] with "qa notas iniciais" | 10 |
| 10 | click css=dialog[open] button[type=submit] | AC-BGR-13 | ok | click css=dialog[open] button[type=submit] | 40 |
| 11 | wait |  | ok | "Consulta "qa notas iniciais" salva." appeared | 99 |
| 12 | reload |  | ok | reloaded | 125 |
| 13 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 236 |
| 14 | click role=button[name="Consultas salvas"] | AC-BGR-13 | ok | click role=button[name="Consultas salvas"] | 68 |
| 15 | wait css=[data-saved-query] |  | ok | css=[data-saved-query] is visible | 101 |
| 16 | snapshot role=dialog |  | ok | aria snapshot: 12 lines | 16 |
| 17 | expect role=dialog | AC-BGR-13 | ok | text of role=dialog (1): "Consultas salvas1 consulta · guardadas no banco do Playqa notas iniciaisaioson_app_db_probeSELECT id, text FROM notes WH…" | 33 |
| 18 | expect role=dialog | AC-BGR-13 | ok | text of role=dialog (1): "Consultas salvas1 consulta · guardadas no banco do Playqa notas iniciaisaioson_app_db_probeSELECT id, text FROM notes WH…" | 8 |
| 19 | click css=[data-saved-query-action="open"] | AC-BGR-13 | ok | click css=[data-saved-query-action="open"] | 44 |
| 20 | wait |  | ok | waited 1500ms | 1506 |
| 21 | expect | AC-BGR-13 | ok | role=tab[name=/qa notas iniciais/][selected] is visible | 4 |
| 22 | expect | AC-BGR-13 | ok | "Nada executado ainda nesta aba" found 1× | 6 |
| 23 | click role=button[name="Consultas salvas"] |  | ok | click role=button[name="Consultas salvas"] | 37 |
| 24 | wait css=[data-saved-query] |  | ok | css=[data-saved-query] is visible | 99 |
| 25 | click css=[data-saved-query-action="remove"] | AC-BGR-13 | ok | click css=[data-saved-query-action="remove"] | 48 |
| 26 | wait |  | ok | waited 800ms | 807 |
| 27 | snapshot css=body |  | ok | aria snapshot: 117 lines (preview 30) | 17 |
| 28 | click role=button[name="Apagar consulta"] | AC-BGR-13 | ok | click role=button[name="Apagar consulta"] | 24 |
| 29 | wait |  | ok | "Consulta "qa notas iniciais" apagada." appeared | 103 |

## Network: 72 requests, 23 failed

