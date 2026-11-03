# Browser walkthrough — qa-image-workbench

- Verdict: **PASS** (61/61 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:28443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-image-workbench.json (sha256 1e9c674f9ca4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-image-workbench.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-39 | PASS | 3, 4, 6, 7, 8, 10, 11, 13, 14, 16, 17, 19, 22, 23, 26, 29, 30, 32, 35, 36, 37, 41, 43, 45, 46, 47, 49, 57, 59 |  |
| AC-BGR-06 | PASS | 3, 4 |  |
| AC-BGR-01 | PASS | 6 |  |
| AC-BGR-12 | PASS | 7, 16, 17 |  |
| AC-BGR-07 | PASS | 8, 10, 11, 13, 14 |  |
| AC-BGR-46 | PASS | 19, 22 |  |
| AC-BGR-08 | PASS | 23, 26, 37 |  |
| AC-BGR-09 | PASS | 29, 30, 32, 35, 36 |  |
| AC-BGR-14 | PASS | 41, 43, 46 |  |
| AC-BGR-15 | PASS | 45 |  |
| AC-BGR-16 | PASS | 47, 49 |  |
| AC-BGR-35 | PASS | 53, 54 |  |
| AC-BGR-18 | PASS | 57, 59 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:28443/apps/db-probe
- Trigger: click css=[data-app-database-action="workbench"]
- Real boundary: POST /api/workbench/execute -> 200: answered 200; POST /api/workbench/execute -> 200: answered 200; POST https://play.127-0-0-1.sslip.io:28443/apps/db-probe → 200
- State change: eval → cleared; text of css=[data-server-panel="databases"] (1): "Bancos de app saem quando o app é desinstalado. Daqui se apagam só os bancos avulsos, e o Play gera um dump antes.Criar …"; css=[data-server-database="play_online"] is not visible; text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, ::1, localhost. Usuários de app pertencem ao app e saem com ele.Criar u…"; role=link[name="Serviços"] >> text=Instalar is not visible; role=tab[name="Cache"] is not visible; "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/" found 1×
- Visible result: url contains "/workbench?db=app%3Adb-probe"; role=complementary[name="Bancos que o Play conhece"] contains "Servidor do Play · MariaDB 11.8.9"; role=complementary[name="Bancos que o Play conhece"] contains "Ocultos: play_online"; role=region[name="Bancada"] contains "Protegido · só leitura"; page shows "/INSERT recusado: o banco está protegido/"; role=table contains "0"; page shows "Banco do sistema"; role=tabpanel contains "não foi enviado"; visible: role=dialog; role=table contains "qa-imagem-liberado"; css=[data-server-panel="databases"] contains "aioson_app_db_probe"; hidden: css=[data-server-database="play_online"]; css=[data-server-panel="users"] contains "usuário do app db-probe"; hidden: role=link[name="Serviços"] >> text=Instalar; hidden: role=tab[name="Cache"]; page shows "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/apps/db-probe | 360 |
| 1 | eval |  | ok | eval → cleared | 37 |
| 2 | reload |  | ok | reloaded | 446 |
| 3 | click css=[data-app-database-action="workbench"] | AC-BGR-39, AC-BGR-06 | ok | click css=[data-app-database-action="workbench"] | 132 |
| 4 | expect | AC-BGR-39, AC-BGR-06 | ok | url is https://play.127-0-0-1.sslip.io:28443/workbench | 612 |
| 5 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 25 |
| 6 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-39, AC-BGR-01 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 11.8.9aioson_app_db_probeapp db-probeLendo as tabelas…Ocultos: play_online, aioson_auth. A ba…" | 45 |
| 7 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-39, AC-BGR-12 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 11.8.9aioson_app_db_probeapp db-probenotes~1_prisma_migrations~1Ocultos: play_online, aioson_…" | 35 |
| 8 | expect role=region[name="Bancada"] | AC-BGR-39, AC-BGR-07 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 17 |
| 9 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "INSERT INTO notes (text) VALUES ('qa-imagem-protegido')" | 45 |
| 10 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-07 | ok | click role=button[name="Executar"] | 195 |
| 11 | expect | AC-BGR-39, AC-BGR-07 | ok | "/INSERT recusado: o banco está protegido/" found 1× | 6 |
| 12 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT COUNT(*) AS total FROM notes WHERE text = 'qa-imagem-protegido'" | 18 |
| 13 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-07 | ok | click role=button[name="Executar"] | 67 |
| 14 | expect role=table | AC-BGR-39, AC-BGR-07 | ok | text of role=table (1): "total0" | 117 |
| 15 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT * FROM play_online.owner_sessions" | 21 |
| 16 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-12 | ok | click role=button[name="Executar"] | 65 |
| 17 | expect | AC-BGR-39, AC-BGR-12 | ok | "Banco do sistema" found 1× | 116 |
| 18 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "GRANT ALL ON *.* TO 'qa'@'%'" | 18 |
| 19 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-46 | ok | click role=button[name="Executar"] | 62 |
| 20 | wait |  | ok | waited 1500ms | 1503 |
| 21 | snapshot role=tabpanel |  | ok | aria snapshot: 7 lines | 18 |
| 22 | expect role=tabpanel | AC-BGR-39, AC-BGR-46 | ok | text of role=tabpanel (1): "1 2 3 4 5GRANT ALL ON *.* TO 'qa'@'%'ExecutarCtrl + EnterSalvar consultalimite: 500 linhas · 1 MB · 30 s por comandoGRAN…" | 8 |
| 23 | click role=button[name="Liberar escrita"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Liberar escrita"] | 27 |
| 24 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_db_probe" | 159 |
| 25 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 14 |
| 26 | click role=button[name="Liberar por 10 minutos"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Liberar por 10 minutos"] | 53 |
| 27 | wait |  | ok | "Escrita liberada" appeared | 214 |
| 28 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "INSERT INTO notes (text) VALUES ('qa-imagem-liberado')" | 15 |
| 29 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-09 | ok | click role=button[name="Executar"] | 54 |
| 30 | expect | AC-BGR-39, AC-BGR-09 | ok | role=dialog is visible | 114 |
| 31 | wait |  | ok | waited 800ms | 811 |
| 32 | click css=dialog[open] button:has-text("Executar") | AC-BGR-39, AC-BGR-09 | ok | click css=dialog[open] button:has-text("Executar") | 173 |
| 33 | wait |  | ok | "1 linha alterada" appeared | 4 |
| 34 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT id, text FROM notes WHERE text LIKE 'qa-imagem%'" | 13 |
| 35 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-09 | ok | click role=button[name="Executar"] | 48 |
| 36 | expect role=table | AC-BGR-39, AC-BGR-09 | ok | text of role=table (1): "idtext1qa-imagem-liberado2qa-imagem-liberado" | 113 |
| 37 | click role=button[name="Voltar ao protegido"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Voltar ao protegido"] | 48 |
| 38 | wait |  | ok | "Protegido · só leitura" appeared | 110 |
| 39 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/workbench/server | 133 |
| 40 | wait |  | ok | "Confirme quem é você para abrir a visão do servidor" appeared | 373 |
| 41 | click role=button[name="Confirmar e abrir"] | AC-BGR-39, AC-BGR-14 | ok | click role=button[name="Confirmar e abrir"] | 37 |
| 42 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 157 |
| 43 | click css=dialog[open] button[type=submit] | AC-BGR-39, AC-BGR-14 | ok | click css=dialog[open] button[type=submit] | 61 |
| 44 | wait css=[data-server-panel="databases"] |  | ok | css=[data-server-panel="databases"] is visible | 229 |
| 45 | expect css=[data-server-panel="databases"] | AC-BGR-39, AC-BGR-15 | ok | text of css=[data-server-panel="databases"] (1): "Bancos de app saem quando o app é desinstalado. Daqui se apagam só os bancos avulsos, e o Play gera um dump antes.Criar …" | 99 |
| 46 | expect | AC-BGR-39, AC-BGR-14 | ok | css=[data-server-database="play_online"] is not visible | 2 |
| 47 | click role=tab[name="Usuários"] | AC-BGR-39, AC-BGR-16 | ok | click role=tab[name="Usuários"] | 36 |
| 48 | wait css=[data-server-panel="users"] |  | ok | css=[data-server-panel="users"] is visible | 3 |
| 49 | expect css=[data-server-panel="users"] | AC-BGR-39, AC-BGR-16 | ok | text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, ::1, localhost. Usuários de app pertencem ao app e saem com ele.Criar u…" | 4 |
| 50 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/workbench/redis | 118 |
| 51 | wait |  | ok | waited 3000ms | 3009 |
| 52 | snapshot css=main |  | ok | aria snapshot: 12 lines | 80 |
| 53 | expect | AC-BGR-35 | ok | role=link[name="Serviços"] >> text=Instalar is not visible | 31 |
| 54 | expect | AC-BGR-35 | ok | role=tab[name="Cache"] is not visible | 3 |
| 55 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/apps/db-probe | 202 |
| 56 | wait |  | ok | "Banco do app" appeared | 58 |
| 57 | click role=button[name="Baixar dump"] | AC-BGR-39, AC-BGR-18 | ok | click role=button[name="Baixar dump"] | 290 |
| 58 | wait |  | ok | "Dump gerado: aioson_app_db_probe-" appeared | 351 |
| 59 | expect | AC-BGR-39, AC-BGR-18 | ok | "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/" found 1× | 9 |
| 60 | wait |  | ok | waited 3000ms | 3001 |

## Network: 200 requests, 67 failed

