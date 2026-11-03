# Browser walkthrough — workbench-read

- Verdict: **PASS** (71/71 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/workbench-read.json (sha256 9a5f62d4baac)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-read.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 227 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-06 | PASS | 7, 9, 11, 16 |  |
| AC-BGR-01 | PASS | 10, 11, 12, 13 |  |
| AC-BGR-12 | PASS | 13, 14, 38 |  |
| AC-BGR-07 | PASS | 15, 31, 35 |  |
| AC-BGR-43 | PASS | 19, 20, 21 |  |
| AC-BGR-02 | PASS | 23, 27, 47, 53, 54, 57, 67, 69 |  |
| AC-BGR-03 | PASS | 24, 50, 60 |  |
| AC-BGR-46 | PASS | 41, 44 |  |
| AC-BGR-04 | PASS | 63 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: eval → cleared; css=[data-app-database-action="workbench"] is visible; url is https://play.127-0-0-1.sslip.io/workbench; text of css=[data-workbench-origin="play_server"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probeLendo as tabelas…"; css=[data-workbench-database="app:db-probe"][aria-current="true"][aria-expanded="true"] is visible; text of css=[data-workbench-database="app:db-probe"] (1): "aioson_app_db_probeapp db-probe"; text of css=[data-workbench-hidden] (1): "Ocultos: aioson_play_online, aioson_auth. A bancada não abre bancos do sistema."; eval → 0; text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…"; css=[data-workbench-result="rows"] is visible; text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…"; text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…"; text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…"; css=[role="tab"] count = 2; text of css=[data-workbench-result="rows"] (1): "0 linhas · 10 ms · notescélulas só leituraExportar CSV"; css=td[data-col="n"] is visible; eval → 0; text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…"; css=td[data-col="n"] is visible; eval → true; text of css=[data-workbench-result="refused-system"] (1): "Banco do sistemaA bancada não abre os bancos do painel e do Auth (aioson_play_online, aioson_auth) nem as tabelas de usu…"; text of css=[data-workbench-result="refused-database"] (1): "DROP DATABASE recusadoCriar ou apagar banco não roda na bancada. O comando não foi enviado. Bancos e usuários se adminis…"; text of css=[data-workbench-result="refused-file"] (1): "SELECT recusadoLer ou gravar arquivo do servidor não roda na bancada. O comando não foi enviado."; text of css=[data-workbench-result="refused-multiple"] (1): "a aba roda um comando por vezO comando não foi enviado."; text of css=[data-workbench-result="rows"] (1): "500 linhas · 8 ms · cortado no limite de 500 linhasExportar CSV"; css=[data-workbench-action="cancel"] is visible; css=[data-workbench-action="run"] is disabled; text of css=[data-workbench-result="cancelled"] (1): "Consulta canceladaO servidor interrompeu o comando. Nada foi alterado."; text of css=[data-workbench-result="error"] (1): "O servidor recusou o comandoTable 'aioson_app_db_probe.tabela_que_nao_existe' doesn't exist"; css=[data-workbench-action="csv"] is visible; css=[role="tab"] count = 3; css=[role="tab"] count = 2
- Visible result: visible: css=[data-app-database-action="workbench"]; url contains "/workbench?db=app%3Adb-probe"; css=[data-workbench-origin="play_server"] contains "Servidor do Play · MariaDB"; visible: css=[data-workbench-database="app:db-probe"][aria-current="true"][aria-expanded="true"]; css=[data-workbench-database="app:db-probe"] contains "app db-probe"; css=[data-workbench-hidden] contains "aioson_play_online, aioson_auth"; css=[data-write-seal="protected"] contains "Protegido · só leitura"; visible: css=[data-workbench-result="rows"]; css=[data-workbench-table-detail="notes"] contains "created_at"; css=[data-workbench-table-detail="notes"] contains "Chave primária"; css=[data-workbench-table-detail="notes"] contains "Índices"; css=[role="tab"] >= 2; css=[data-workbench-result="rows"] contains "notes"; visible: css=td[data-col="n"]; css=[data-workbench-result="refused-write"] contains "UPDATE recusado: o banco está protegido"; visible: css=td[data-col="n"]; css=[data-workbench-result="refused-system"] contains "Banco do sistema"; css=[data-workbench-result="refused-database"] contains "Visão do servidor"; css=[data-workbench-result="refused-file"] contains "arquivo"; css=[data-workbench-result="refused-multiple"] contains "um comando por vez"; css=[data-workbench-result="rows"] contains "cortado no limite de 500 linhas"; visible: css=[data-workbench-action="cancel"]; disabled: css=[data-workbench-action="run"]; css=[data-workbench-result="cancelled"] contains "Consulta cancelada"; css=[data-workbench-result="error"] contains "tabela_que_nao_existe"; visible: css=[data-workbench-action="csv"]; css=[role="tab"] >= 3; css=[role="tab"] = 2

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 276 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 88 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 22 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 73 |
| 4 | wait |  | ok | waited 8000ms | 8008 |
| 5 | eval |  | ok | eval → cleared | 7 |
| 6 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 255 |
| 7 | expect | AC-BGR-06 | ok | css=[data-app-database-action="workbench"] is visible | 75 |
| 8 | click css=[data-app-database-action="workbench"] |  | ok | click css=[data-app-database-action="workbench"] | 102 |
| 9 | expect | AC-BGR-06 | ok | url is https://play.127-0-0-1.sslip.io/workbench | 306 |
| 10 | expect css=[data-workbench-origin="play_server"] | AC-BGR-01 | ok | text of css=[data-workbench-origin="play_server"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probeLendo as tabelas…" | 156 |
| 11 | expect | AC-BGR-01, AC-BGR-06 | ok | css=[data-workbench-database="app:db-probe"][aria-current="true"][aria-expanded="true"] is visible | 4 |
| 12 | expect css=[data-workbench-database="app:db-probe"] | AC-BGR-01 | ok | text of css=[data-workbench-database="app:db-probe"] (1): "aioson_app_db_probeapp db-probe" | 9 |
| 13 | expect css=[data-workbench-hidden] | AC-BGR-01, AC-BGR-12 | ok | text of css=[data-workbench-hidden] (1): "Ocultos: aioson_play_online, aioson_auth. A bancada não abre bancos do sistema." | 8 |
| 14 | eval | AC-BGR-12 | ok | eval → 0 | 3 |
| 15 | expect css=[data-write-seal="protected"] | AC-BGR-07 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 131 |
| 16 | expect | AC-BGR-06 | ok | css=[data-workbench-result="rows"] is visible | 4 |
| 17 | screenshot |  | ok | screenshot workbench-read-step-17-workbench-open.png | 150 |
| 18 | click css=[data-workbench-table-toggle="app:db-probe|.notes"] |  | ok | click css=[data-workbench-table-toggle="app:db-probe\|.notes"] | 64 |
| 19 | expect css=[data-workbench-table-detail="notes"] | AC-BGR-43 | ok | text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…" | 118 |
| 20 | expect css=[data-workbench-table-detail="notes"] | AC-BGR-43 | ok | text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…" | 8 |
| 21 | expect css=[data-workbench-table-detail="notes"] | AC-BGR-43 | ok | text of css=[data-workbench-table-detail="notes"] (1): "Colunasidint(11)não nulotextvarchar(500)não nulocreated_atdatetime(3)não nulopadrão current_timestamp(3)Chave primáriaid…" | 5 |
| 22 | click css=[data-workbench-table="app:db-probe|.notes"] |  | ok | click css=[data-workbench-table="app:db-probe\|.notes"] | 50 |
| 23 | expect css=[role="tab"] | AC-BGR-02 | ok | css=[role="tab"] count = 2 | 5 |
| 24 | expect css=[data-workbench-result="rows"] | AC-BGR-03 | ok | text of css=[data-workbench-result="rows"] (1): "0 linhas · 10 ms · notescélulas só leituraExportar CSV" | 125 |
| 25 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT COUNT(*) AS n FROM notes" | 37 |
| 26 | press css=[data-workbench-editor] |  | ok | pressed Control+Enter on css=[data-workbench-editor] | 31 |
| 27 | expect | AC-BGR-02 | ok | css=td[data-col="n"] is visible | 117 |
| 28 | eval |  | ok | eval → 0 | 2 |
| 29 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = 'alterado pela bancada'" | 21 |
| 30 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 62 |
| 31 | expect css=[data-workbench-result="refused-write"] | AC-BGR-07 | ok | text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…" | 119 |
| 32 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT COUNT(*) AS n FROM notes" | 16 |
| 33 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 66 |
| 34 | expect |  | ok | css=td[data-col="n"] is visible | 120 |
| 35 | eval | AC-BGR-07 | ok | eval → true | 3 |
| 36 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT * FROM mysql.user" | 18 |
| 37 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 57 |
| 38 | expect css=[data-workbench-result="refused-system"] | AC-BGR-12 | ok | text of css=[data-workbench-result="refused-system"] (1): "Banco do sistemaA bancada não abre os bancos do painel e do Auth (aioson_play_online, aioson_auth) nem as tabelas de usu…" | 129 |
| 39 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "DROP DATABASE aioson_app_db_probe" | 21 |
| 40 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 61 |
| 41 | expect css=[data-workbench-result="refused-database"] | AC-BGR-46 | ok | text of css=[data-workbench-result="refused-database"] (1): "DROP DATABASE recusadoCriar ou apagar banco não roda na bancada. O comando não foi enviado. Bancos e usuários se adminis…" | 124 |
| 42 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT * FROM notes INTO OUTFILE '/tmp/bancada.txt'" | 15 |
| 43 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 60 |
| 44 | expect css=[data-workbench-result="refused-file"] | AC-BGR-46 | ok | text of css=[data-workbench-result="refused-file"] (1): "SELECT recusadoLer ou gravar arquivo do servidor não roda na bancada. O comando não foi enviado." | 129 |
| 45 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT 1; SELECT 2" | 16 |
| 46 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 61 |
| 47 | expect css=[data-workbench-result="refused-multiple"] | AC-BGR-02 | ok | text of css=[data-workbench-result="refused-multiple"] (1): "a aba roda um comando por vezO comando não foi enviado." | 129 |
| 48 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with (masked) | 19 |
| 49 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 66 |
| 50 | expect css=[data-workbench-result="rows"] | AC-BGR-03 | ok | text of css=[data-workbench-result="rows"] (1): "500 linhas · 8 ms · cortado no limite de 500 linhasExportar CSV" | 124 |
| 51 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT SLEEP(60)" | 25 |
| 52 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 72 |
| 53 | expect | AC-BGR-02 | ok | css=[data-workbench-action="cancel"] is visible | 2 |
| 54 | expect | AC-BGR-02 | ok | css=[data-workbench-action="run"] is disabled | 6 |
| 55 | wait |  | ok | waited 1500ms | 1513 |
| 56 | click css=[data-workbench-action="cancel"] |  | ok | click css=[data-workbench-action="cancel"] | 53 |
| 57 | expect css=[data-workbench-result="cancelled"] | AC-BGR-02 | ok | text of css=[data-workbench-result="cancelled"] (1): "Consulta canceladaO servidor interrompeu o comando. Nada foi alterado." | 126 |
| 58 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT * FROM tabela_que_nao_existe" | 18 |
| 59 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 84 |
| 60 | expect css=[data-workbench-result="error"] | AC-BGR-03 | ok | text of css=[data-workbench-result="error"] (1): "O servidor recusou o comandoTable 'aioson_app_db_probe.tabela_que_nao_existe' doesn't exist" | 129 |
| 61 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, text, created_at FROM notes" | 21 |
| 62 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 66 |
| 63 | expect | AC-BGR-04 | ok | css=[data-workbench-action="csv"] is visible | 119 |
| 64 | click css=[data-workbench-action="csv"] |  | ok | click css=[data-workbench-action="csv"] | 371 |
| 65 | wait |  | ok | waited 2000ms | 2004 |
| 66 | click css=[data-workbench-action="add-tab"] |  | ok | click css=[data-workbench-action="add-tab"] | 45 |
| 67 | expect css=[role="tab"] | AC-BGR-02 | ok | css=[role="tab"] count = 3 | 6 |
| 68 | click role=button[name=/^Fechar aba/] >> last |  | ok | click role=button[name=/^Fechar aba/] >> last | 96 |
| 69 | expect css=[role="tab"] | AC-BGR-02 | ok | css=[role="tab"] count = 2 | 4 |
| 70 | screenshot |  | ok | screenshot workbench-read-step-70-workbench-final.png | 248 |

## Network: 98 requests, 31 failed

