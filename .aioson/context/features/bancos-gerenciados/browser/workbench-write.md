# Browser walkthrough — workbench-write

- Verdict: **PASS** (122/122 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write.json (sha256 27cf37e00c5e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-write.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (6 file(s), 597 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-07 | PASS | 7, 86 |  |
| AC-BGR-08 | PASS | 10, 11, 15, 22, 23, 24, 25, 81, 82, 86 |  |
| AC-BGR-36 | PASS | 10, 19 |  |
| AC-BGR-09 | PASS | 29, 31, 34, 36, 39, 42, 46, 48 |  |
| AC-BGR-10 | PASS | 51, 55, 56, 59, 61, 62, 76, 79, 83 |  |
| AC-BGR-13 | PASS | 89, 92, 95, 97, 99, 102, 103, 106, 107, 108, 111, 113, 115, 117, 119, 120 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: eval → cleared; text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…"; css=[data-workbench-action="run"] is visible; css=[data-reauth-dialog="password"] is visible; text of css=dialog[open] (1): "Liberar escrita em aioson_app_db_probe?Por 10 minutos, UPDATE, INSERT, DELETE e mudanças de estrutura rodam neste banco,…"; text of css=[data-reauth-error="name"] (1): "O nome não confere. Digite aioson_app_db_probe."; text of css=[data-reauth-error="invalid"] (1): "Senha incorreta. Na quinta tentativa errada em 15 minutos, novas tentativas pausam por 15 minutos."; text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…"; css=[data-write-countdown] is visible; text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos."; css=[data-workbench-database="app:db-probe"] .lucide-lock-open is visible; text of css=[data-write-confirm="rows_affected"] (1): "DELETE sem WHERE em notes?O DELETE atinge as 0 linhas de notes. A bancada não desfaz isso depois de confirmado.A auditor…"; text of css=[data-workbench-result="write"] (1): "0 linhas alteradas em notesExecutado em 3 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quand…"; text of css=dialog[open] (1): "Executar INSERT em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…"; text of css=[data-workbench-result="write"] (1): "3 linhas alteradas em notesExecutado em 20 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quan…"; text of css=[data-write-confirm="rows_affected"] (1): "UPDATE sem WHERE em notes?O UPDATE atinge as 3 linhas de notes. A bancada não desfaz isso depois de confirmado.A auditor…"; text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco."; text of css=[data-workbench-result="write"] (1): "3 linhas alteradas em notesExecutado em 20 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quan…"; text of css=dialog[open] (1): "Executar UPDATE em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…"; text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 11 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…"; css=table[data-editable="true"] is visible; text of css=[data-workbench-pending] (1): "1 alteração pendente em notes. Nada mudou no banco ainda.DescartarAplicar alterações"; text of css=td[data-pending="true"] (1): "primeira (grade)"; text of css=[data-confirm-dialog="apply-edits"] (1): "Aplicar 1 alteração em notes?As linhas mudam agora em aioson_app_db_probe, numa transação só. Se alguma mudou desde a le…"; text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco.1 linha atualizada em notes. Registrado…"; text of css=tbody tr:nth-child(1) td[data-col="text"] (1): "primeira (grade)"; css=[data-workbench-pending] is visible; text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 11 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…"; text of css=[data-workbench-pending] (1): "1 alteração pendente em notes. Nada mudou no banco ainda.DescartarAplicar alterações"; text of css=[data-workbench-result="edit-conflict"] (1): "Linhas mudaram desde a leituraAs linhas 3 mudaram ou sumiram desde que a grade as leu. Nada foi aplicado. Recarregue e e…"; text of css=tbody tr:nth-child(3) td[data-col="text"] (1): "terceira (por fora)"; text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…"; text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco.1 linha atualizada em notes. Registrado…"; css=table[data-editable="true"] is not visible; text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…"; css=[data-save-query="new"] is visible; text of css=[data-save-query-error] (1): "Dê um nome à consulta."; text of css=[data-toasts] (1): "Nada foi enviado ao banco.1 linha atualizada em notes. Registrado na auditoria.De volta ao modo protegido.Consulta "Nota…"; text of css=[data-saved-query] (1): "Notas editadasaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%'Abrir"; css=[data-save-query="rename"] is visible; text of css=[data-toasts] (1): "1 linha atualizada em notes. Registrado na auditoria.De volta ao modo protegido.Consulta "Notas editadas" salva.Consulta…"; text of css=[data-saved-query] (1): "Notas editadas na gradeaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%'Abrir"; text of css=[role="tab"][aria-selected="true"] (1): "Notas editadas na gradedb_probe"; eval → SELECT id, text FROM notes WHERE text LIKE '%(grade)%'; css=[data-workbench-result="empty"] is visible; text of css=[data-save-query="from_saved"] (1): "Salvar consultaFica na biblioteca de consultas, guardada no banco do Play, para abrir de novo em qualquer aba.NomeObriga…"; text of css=[data-toasts] (1): "De volta ao modo protegido.Consulta "Notas editadas" salva.Consulta renomeada para "Notas editadas na grade".Consulta "N…"; text of css=[data-saved-query] (1): "Notas editadas na gradeaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%' ORDER BY idAbrir"; text of css=[data-confirm-dialog="remove-saved-query"] (1): "Apagar a consulta "Notas editadas na grade"?Ela sai da biblioteca. Abas já abertas com ela continuam como estão.Cancelar…"; text of css=[data-toasts] (1): "Consulta "Notas editadas" salva.Consulta renomeada para "Notas editadas na grade".Consulta "Notas editadas na grade" atu…"; css=[data-saved-queries="empty"] is visible
- Visible result: css=[data-write-seal="protected"] contains "Protegido · só leitura"; visible: css=[data-workbench-action="run"]; visible: css=[data-reauth-dialog="password"]; css=dialog[open] contains "Liberar escrita em aioson_app_db_probe?"; css=[data-reauth-error="name"] contains "O nome não confere. Digite aioson_app_db_probe."; css=[data-reauth-error="invalid"] contains "Senha incorreta"; css=[data-write-seal="unlocked"] contains "Escrita liberada"; visible: css=[data-write-countdown]; css=[data-toasts] contains "Escrita liberada em aioson_app_db_probe por 10 minutos."; visible: css=[data-workbench-database="app:db-probe"] .lucide-lock-open; css=[data-write-confirm="rows_affected"] contains "DELETE sem WHERE em notes?"; css=[data-workbench-result="write"] contains "em notes"; css=dialog[open] contains "INSERT"; css=[data-workbench-result="write"] contains "3 linhas alteradas em notes"; css=[data-write-confirm="rows_affected"] contains "O UPDATE atinge as 3 linhas de notes."; css=[data-toasts] contains "Nada foi enviado ao banco."; css=[data-workbench-result="write"] contains "3 linhas alteradas em notes"; css=dialog[open] contains "Executar UPDATE em notes?"; css=[data-workbench-result="write"] contains "1 linha alterada em notes"; visible: css=table[data-editable="true"]; css=[data-workbench-pending] contains "1 alteração pendente"; css=td[data-pending="true"] contains "primeira (grade)"; css=[data-confirm-dialog="apply-edits"] contains "Aplicar 1 alteração em notes?"; css=[data-toasts] contains "1 linha atualizada em notes"; css=tbody tr:nth-child(1) td[data-col="text"] contains "primeira (grade)"; visible: css=[data-workbench-pending]; css=[data-workbench-result="write"] contains "1 linha alterada em notes"; css=[data-workbench-pending] contains "1 alteração pendente"; css=[data-workbench-result="edit-conflict"] contains "mudaram ou sumiram desde que a grade as leu. Nada foi aplicado."; css=tbody tr:nth-child(3) td[data-col="text"] contains "terceira (por fora)"; css=[data-write-seal="protected"] contains "Protegido · só leitura"; css=[data-toasts] contains "De volta ao modo protegido."; hidden: css=table[data-editable="true"]; css=[data-workbench-result="refused-write"] contains "UPDATE recusado: o banco está protegido"; visible: css=[data-save-query="new"]; css=[data-save-query-error] contains "Dê um nome à consulta."; css=[data-toasts] contains "Consulta "Notas editadas" salva."; css=[data-saved-query] contains "Notas editadas"; visible: css=[data-save-query="rename"]; css=[data-toasts] contains "Consulta renomeada para "Notas editadas na grade"."; css=[data-saved-query] contains "Notas editadas na grade"; css=[role="tab"][aria-selected="true"] contains "Notas editadas na grade"; visible: css=[data-workbench-result="empty"]; css=[data-save-query="from_saved"] contains "Atualizar Notas editadas na grade"; css=[data-toasts] contains "Consulta "Notas editadas na grade" atualizada."; css=[data-saved-query] contains "ORDER BY id"; css=[data-confirm-dialog="remove-saved-query"] contains "Apagar a consulta "Notas editadas na grade"?"; css=[data-toasts] contains "Consulta "Notas editadas na grade" apagada."; visible: css=[data-saved-queries="empty"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 363 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 82 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 21 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 82 |
| 4 | wait |  | ok | waited 8000ms | 8013 |
| 5 | eval |  | ok | eval → cleared | 7 |
| 6 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 446 |
| 7 | expect css=[data-write-seal="protected"] | AC-BGR-07 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 472 |
| 8 | expect |  | ok | css=[data-workbench-action="run"] is visible | 32 |
| 9 | click css=[data-workbench-action="unlock"] |  | ok | click css=[data-workbench-action="unlock"] | 55 |
| 10 | expect | AC-BGR-08, AC-BGR-36 | ok | css=[data-reauth-dialog="password"] is visible | 114 |
| 11 | expect css=dialog[open] | AC-BGR-08 | ok | text of css=dialog[open] (1): "Liberar escrita em aioson_app_db_probe?Por 10 minutos, UPDATE, INSERT, DELETE e mudanças de estrutura rodam neste banco,…" | 7 |
| 12 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_prob" | 13 |
| 13 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 14 |
| 14 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 51 |
| 15 | expect css=[data-reauth-error="name"] | AC-BGR-08 | ok | text of css=[data-reauth-error="name"] (1): "O nome não confere. Digite aioson_app_db_probe." | 4 |
| 16 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_probe" | 11 |
| 17 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 12 |
| 18 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 48 |
| 19 | expect css=[data-reauth-error="invalid"] | AC-BGR-36 | ok | text of css=[data-reauth-error="invalid"] (1): "Senha incorreta. Na quinta tentativa errada em 15 minutos, novas tentativas pausam por 15 minutos." | 124 |
| 20 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 10 |
| 21 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 50 |
| 22 | expect css=[data-write-seal="unlocked"] | AC-BGR-08 | ok | text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 114 |
| 23 | expect | AC-BGR-08 | ok | css=[data-write-countdown] is visible | 2 |
| 24 | expect css=[data-toasts] | AC-BGR-08 | ok | text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos." | 3 |
| 25 | expect | AC-BGR-08 | ok | css=[data-workbench-database="app:db-probe"] .lucide-lock-open is visible | 2 |
| 26 | screenshot |  | ok | screenshot workbench-write-step-26-write-unlocked.png | 227 |
| 27 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "DELETE FROM notes" | 14 |
| 28 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 55 |
| 29 | expect css=[data-write-confirm="rows_affected"] | AC-BGR-09 | ok | text of css=[data-write-confirm="rows_affected"] (1): "DELETE sem WHERE em notes?O DELETE atinge as 0 linhas de notes. A bancada não desfaz isso depois de confirmado.A auditor…" | 124 |
| 30 | click css=[data-write-confirm-action="confirm"] |  | ok | click css=[data-write-confirm-action="confirm"] | 58 |
| 31 | expect css=[data-workbench-result="write"] | AC-BGR-09 | ok | text of css=[data-workbench-result="write"] (1): "0 linhas alteradas em notesExecutado em 3 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quand…" | 113 |
| 32 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "INSERT INTO notes (text) VALUES ('primeira'), ('segunda'), ('terceira')" | 13 |
| 33 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 56 |
| 34 | expect css=dialog[open] | AC-BGR-09 | ok | text of css=dialog[open] (1): "Executar INSERT em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…" | 119 |
| 35 | click css=[data-write-confirm-action="confirm"] |  | ok | click css=[data-write-confirm-action="confirm"] | 53 |
| 36 | expect css=[data-workbench-result="write"] | AC-BGR-09 | ok | text of css=[data-workbench-result="write"] (1): "3 linhas alteradas em notesExecutado em 20 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quan…" | 118 |
| 37 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = text" | 24 |
| 38 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 80 |
| 39 | expect css=[data-write-confirm="rows_affected"] | AC-BGR-09 | ok | text of css=[data-write-confirm="rows_affected"] (1): "UPDATE sem WHERE em notes?O UPDATE atinge as 3 linhas de notes. A bancada não desfaz isso depois de confirmado.A auditor…" | 115 |
| 40 | screenshot |  | ok | screenshot workbench-write-step-40-write-confirm.png | 140 |
| 41 | click css=[data-write-confirm-action="cancel"] |  | ok | click css=[data-write-confirm-action="cancel"] | 52 |
| 42 | expect css=[data-toasts] | AC-BGR-09 | ok | text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco." | 4 |
| 43 | expect css=[data-workbench-result="write"] |  | ok | text of css=[data-workbench-result="write"] (1): "3 linhas alteradas em notesExecutado em 20 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quan…" | 4 |
| 44 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = 'segunda (bancada)' WHERE text = 'segunda'" | 16 |
| 45 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 60 |
| 46 | expect css=dialog[open] | AC-BGR-09 | ok | text of css=dialog[open] (1): "Executar UPDATE em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…" | 114 |
| 47 | click css=[data-write-confirm-action="confirm"] |  | ok | click css=[data-write-confirm-action="confirm"] | 53 |
| 48 | expect css=[data-workbench-result="write"] | AC-BGR-09 | ok | text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 11 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…" | 120 |
| 49 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, text FROM notes ORDER BY id" | 18 |
| 50 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 63 |
| 51 | expect | AC-BGR-10 | ok | css=table[data-editable="true"] is visible | 122 |
| 52 | dblclick css=tbody tr:nth-child(1) td[data-col="text"] |  | ok | dblclick css=tbody tr:nth-child(1) td[data-col="text"] | 56 |
| 53 | fill css=[data-workbench-cell-input] |  | ok | filled css=[data-workbench-cell-input] with "primeira (grade)" | 11 |
| 54 | press css=[data-workbench-cell-input] |  | ok | pressed Enter on css=[data-workbench-cell-input] | 25 |
| 55 | expect css=[data-workbench-pending] | AC-BGR-10 | ok | text of css=[data-workbench-pending] (1): "1 alteração pendente em notes. Nada mudou no banco ainda.DescartarAplicar alterações" | 6 |
| 56 | expect css=td[data-pending="true"] | AC-BGR-10 | ok | text of css=td[data-pending="true"] (1): "primeira (grade)" | 4 |
| 57 | screenshot |  | ok | screenshot workbench-write-step-57-write-pending-edit.png | 138 |
| 58 | click css=[data-workbench-action="apply"] |  | ok | click css=[data-workbench-action="apply"] | 53 |
| 59 | expect css=[data-confirm-dialog="apply-edits"] | AC-BGR-10 | ok | text of css=[data-confirm-dialog="apply-edits"] (1): "Aplicar 1 alteração em notes?As linhas mudam agora em aioson_app_db_probe, numa transação só. Se alguma mudou desde a le…" | 4 |
| 60 | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action… |  | ok | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action="confirm"] | 55 |
| 61 | expect css=[data-toasts] | AC-BGR-10 | ok | text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco.1 linha atualizada em notes. Registrado…" | 123 |
| 62 | expect css=tbody tr:nth-child(1) td[data-col="text"] | AC-BGR-10 | ok | text of css=tbody tr:nth-child(1) td[data-col="text"] (1): "primeira (grade)" | 4 |
| 63 | dblclick css=tbody tr:nth-child(3) td[data-col="text"] |  | ok | dblclick css=tbody tr:nth-child(3) td[data-col="text"] | 35 |
| 64 | fill css=[data-workbench-cell-input] |  | ok | filled css=[data-workbench-cell-input] with "terceira (grade)" | 11 |
| 65 | press css=[data-workbench-cell-input] |  | ok | pressed Enter on css=[data-workbench-cell-input] | 15 |
| 66 | expect |  | ok | css=[data-workbench-pending] is visible | 2 |
| 67 | click css=[data-workbench-action="add-tab"] |  | ok | click css=[data-workbench-action="add-tab"] | 43 |
| 68 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = 'terceira (por fora)' WHERE text = 'terceira'" | 16 |
| 69 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 50 |
| 70 | click css=[data-write-confirm-action="confirm"] |  | ok | click css=[data-write-confirm-action="confirm"] | 155 |
| 71 | expect css=[data-workbench-result="write"] |  | ok | text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 11 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…" | 112 |
| 72 | click css=[role="tab"] >> nth=0 |  | ok | click css=[role="tab"] >> nth=0 | 61 |
| 73 | expect css=[data-workbench-pending] |  | ok | text of css=[data-workbench-pending] (1): "1 alteração pendente em notes. Nada mudou no banco ainda.DescartarAplicar alterações" | 7 |
| 74 | click css=[data-workbench-action="apply"] |  | ok | click css=[data-workbench-action="apply"] | 62 |
| 75 | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action… |  | ok | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action="confirm"] | 61 |
| 76 | expect css=[data-workbench-result="edit-conflict"] | AC-BGR-10 | ok | text of css=[data-workbench-result="edit-conflict"] (1): "Linhas mudaram desde a leituraAs linhas 3 mudaram ou sumiram desde que a grade as leu. Nada foi aplicado. Recarregue e e…" | 118 |
| 77 | screenshot |  | ok | screenshot workbench-write-step-77-write-edit-conflict.png | 127 |
| 78 | click css=[data-workbench-action="reload"] |  | ok | click css=[data-workbench-action="reload"] | 48 |
| 79 | expect css=tbody tr:nth-child(3) td[data-col="text"] | AC-BGR-10 | ok | text of css=tbody tr:nth-child(3) td[data-col="text"] (1): "terceira (por fora)" | 123 |
| 80 | click css=[data-workbench-action="lock"] |  | ok | click css=[data-workbench-action="lock"] | 46 |
| 81 | expect css=[data-write-seal="protected"] | AC-BGR-08 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 114 |
| 82 | expect css=[data-toasts] | AC-BGR-08 | ok | text of css=[data-toasts] (1): "Escrita liberada em aioson_app_db_probe por 10 minutos.Nada foi enviado ao banco.1 linha atualizada em notes. Registrado…" | 4 |
| 83 | expect | AC-BGR-10 | ok | css=table[data-editable="true"] is not visible | 4 |
| 84 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = 'depois do prazo'" | 20 |
| 85 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 61 |
| 86 | expect css=[data-workbench-result="refused-write"] | AC-BGR-07, AC-BGR-08 | ok | text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…" | 113 |
| 87 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, text FROM notes WHERE text LIKE '%(grade)%'" | 16 |
| 88 | click css=[data-workbench-action="save-query"] |  | ok | click css=[data-workbench-action="save-query"] | 57 |
| 89 | expect | AC-BGR-13 | ok | css=[data-save-query="new"] is visible | 5 |
| 90 | fill css=[data-save-query-field="name"] |  | ok | filled css=[data-save-query-field="name"] with "   " | 13 |
| 91 | click css=[data-save-query-action="save"] |  | ok | click css=[data-save-query-action="save"] | 58 |
| 92 | expect css=[data-save-query-error] | AC-BGR-13 | ok | text of css=[data-save-query-error] (1): "Dê um nome à consulta." | 5 |
| 93 | fill css=[data-save-query-field="name"] |  | ok | filled css=[data-save-query-field="name"] with "Notas editadas" | 18 |
| 94 | click css=[data-save-query-action="save"] |  | ok | click css=[data-save-query-action="save"] | 63 |
| 95 | expect css=[data-toasts] | AC-BGR-13 | ok | text of css=[data-toasts] (1): "Nada foi enviado ao banco.1 linha atualizada em notes. Registrado na auditoria.De volta ao modo protegido.Consulta "Nota…" | 121 |
| 96 | click css=[data-workbench-action="saved-queries"] |  | ok | click css=[data-workbench-action="saved-queries"] | 47 |
| 97 | expect css=[data-saved-query] | AC-BGR-13 | ok | text of css=[data-saved-query] (1): "Notas editadasaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%'Abrir" | 124 |
| 98 | click css=[data-saved-query-action="rename"] |  | ok | click css=[data-saved-query-action="rename"] | 43 |
| 99 | expect | AC-BGR-13 | ok | css=[data-save-query="rename"] is visible | 4 |
| 100 | fill css=[data-save-query="rename"] [data-save-query-field="name"… |  | ok | filled css=[data-save-query="rename"] [data-save-query-field="name"] with "Notas editadas na grade" | 10 |
| 101 | click css=[data-save-query="rename"] [data-save-query-action="save… |  | ok | click css=[data-save-query="rename"] [data-save-query-action="save"] | 41 |
| 102 | expect css=[data-toasts] | AC-BGR-13 | ok | text of css=[data-toasts] (1): "1 linha atualizada em notes. Registrado na auditoria.De volta ao modo protegido.Consulta "Notas editadas" salva.Consulta…" | 124 |
| 103 | expect css=[data-saved-query] | AC-BGR-13 | ok | text of css=[data-saved-query] (1): "Notas editadas na gradeaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%'Abrir" | 127 |
| 104 | screenshot |  | ok | screenshot workbench-write-step-104-saved-queries-drawer.png | 112 |
| 105 | click css=[data-saved-query-action="open"] |  | ok | click css=[data-saved-query-action="open"] | 79 |
| 106 | expect css=[role="tab"][aria-selected="true"] | AC-BGR-13 | ok | text of css=[role="tab"][aria-selected="true"] (1): "Notas editadas na gradedb_probe" | 8 |
| 107 | eval | AC-BGR-13 | ok | eval → SELECT id, text FROM notes WHERE text LIKE '%(grade)%' | 3 |
| 108 | expect | AC-BGR-13 | ok | css=[data-workbench-result="empty"] is visible | 5 |
| 109 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, text FROM notes WHERE text LIKE '%(grade)%' ORDER BY id" | 19 |
| 110 | click css=[data-workbench-action="save-query"] |  | ok | click css=[data-workbench-action="save-query"] | 63 |
| 111 | expect css=[data-save-query="from_saved"] | AC-BGR-13 | ok | text of css=[data-save-query="from_saved"] (1): "Salvar consultaFica na biblioteca de consultas, guardada no banco do Play, para abrir de novo em qualquer aba.NomeObriga…" | 119 |
| 112 | click css=[data-save-query-action="update"] |  | ok | click css=[data-save-query-action="update"] | 68 |
| 113 | expect css=[data-toasts] | AC-BGR-13 | ok | text of css=[data-toasts] (1): "De volta ao modo protegido.Consulta "Notas editadas" salva.Consulta renomeada para "Notas editadas na grade".Consulta "N…" | 118 |
| 114 | click css=[data-workbench-action="saved-queries"] |  | ok | click css=[data-workbench-action="saved-queries"] | 60 |
| 115 | expect css=[data-saved-query] | AC-BGR-13 | ok | text of css=[data-saved-query] (1): "Notas editadas na gradeaioson_app_db_probeSELECT id, text FROM notes WHERE text LIKE '%(grade)%' ORDER BY idAbrir" | 111 |
| 116 | click css=[data-saved-query-action="remove"] |  | ok | click css=[data-saved-query-action="remove"] | 32 |
| 117 | expect css=[data-confirm-dialog="remove-saved-query"] | AC-BGR-13 | ok | text of css=[data-confirm-dialog="remove-saved-query"] (1): "Apagar a consulta "Notas editadas na grade"?Ela sai da biblioteca. Abas já abertas com ela continuam como estão.Cancelar…" | 7 |
| 118 | click css=[data-confirm-dialog="remove-saved-query"] [data-confirm… |  | ok | click css=[data-confirm-dialog="remove-saved-query"] [data-confirm-action="confirm"] | 42 |
| 119 | expect css=[data-toasts] | AC-BGR-13 | ok | text of css=[data-toasts] (1): "Consulta "Notas editadas" salva.Consulta renomeada para "Notas editadas na grade".Consulta "Notas editadas na grade" atu…" | 113 |
| 120 | expect | AC-BGR-13 | ok | css=[data-saved-queries="empty"] is visible | 3 |
| 121 | screenshot |  | ok | screenshot workbench-write-step-121-write-final.png | 106 |

## Network: 94 requests, 31 failed

