# Browser walkthrough — qa-hosted-workbench

- Verdict: **PASS** (65/65 steps executed ok)
- Target: https://cliente.127-0-0-1.sslip.io:8443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-hosted-workbench.json (sha256 e3cb82b74e19)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-hosted-workbench.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-39 | PASS | 3, 4, 6, 7, 8, 10, 11, 13, 14, 16, 17, 19, 22, 23, 26, 29, 30, 32, 35, 36, 37, 41, 43, 45, 46, 47, 49, 57, 59, 63, 64 |  |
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

- Entry: https://cliente.127-0-0-1.sslip.io:8443/apps/db-probe
- Trigger: click css=[data-app-database-action="workbench"]
- Real boundary: POST /api/workbench/execute -> 200: answered 200; POST /api/workbench/execute -> 200: answered 200; POST https://cliente.127-0-0-1.sslip.io:8443/apps/db-probe → 200
- State change: eval → cleared; text of css=[data-server-panel="databases"] (1): "Bancos de app saem quando o app é desinstalado. Daqui se apagam só os bancos avulsos, e o Play gera um dump antes.Criar …"; css=[data-server-database="play_online"] is not visible; text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, ::1, localhost. Usuários de app pertencem ao app e saem com ele.Criar u…"; role=link[name="Serviços"] >> text=Instalar is not visible; role=tab[name="Cache"] is not visible; "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/" found 1×; role=button[name=/^Instalar/] is not visible; text of css=main (1): "ServiçosServiços de plataforma que o painel opera nesta VPS.Servidores de bancoinstalados pelo pacote da distribuição, g…"
- Visible result: url contains "/workbench?db=app%3Adb-probe"; role=complementary[name="Bancos que o Play conhece"] contains "Servidor do Play · MariaDB 11.8.9"; role=complementary[name="Bancos que o Play conhece"] contains "Ocultos: play_online"; role=region[name="Bancada"] contains "Protegido · só leitura"; page shows "/INSERT recusado: o banco está protegido/"; role=table contains "0"; page shows "Banco do sistema"; role=tabpanel contains "não foi enviado"; visible: role=dialog; role=table contains "qa-hospedada-liberado"; css=[data-server-panel="databases"] contains "aioson_app_db_probe"; hidden: css=[data-server-database="play_online"]; css=[data-server-panel="users"] contains "usuário do app db-probe"; hidden: role=link[name="Serviços"] >> text=Instalar; hidden: role=tab[name="Cache"]; page shows "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/"; hidden: role=button[name=/^Instalar/]; css=main contains "instalar servidores de banco só existe no VPS"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps/db-probe | 458 |
| 1 | eval |  | ok | eval → cleared | 22 |
| 2 | reload |  | ok | reloaded | 430 |
| 3 | click css=[data-app-database-action="workbench"] | AC-BGR-39, AC-BGR-06 | ok | click css=[data-app-database-action="workbench"] | 120 |
| 4 | expect | AC-BGR-39, AC-BGR-06 | ok | url is https://cliente.127-0-0-1.sslip.io:8443/workbench | 203 |
| 5 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 115 |
| 6 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-39, AC-BGR-01 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 11.8.9aioson_app_db_probeapp db-probenotes~0_prisma_migrations~1Ocultos: play_online, aioson_…" | 73 |
| 7 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-39, AC-BGR-12 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 11.8.9aioson_app_db_probeapp db-probenotes~0_prisma_migrations~1Ocultos: play_online, aioson_…" | 9 |
| 8 | expect role=region[name="Bancada"] | AC-BGR-39, AC-BGR-07 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 5 |
| 9 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "INSERT INTO notes (text) VALUES ('qa-hospedada-protegido')" | 30 |
| 10 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-07 | ok | click role=button[name="Executar"] | 167 |
| 11 | expect | AC-BGR-39, AC-BGR-07 | ok | "/INSERT recusado: o banco está protegido/" found 1× | 5 |
| 12 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT COUNT(*) AS total FROM notes WHERE text = 'qa-hospedada-protegido'" | 15 |
| 13 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-07 | ok | click role=button[name="Executar"] | 55 |
| 14 | expect role=table | AC-BGR-39, AC-BGR-07 | ok | text of role=table (1): "total0" | 118 |
| 15 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT * FROM play_online.owner_sessions" | 12 |
| 16 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-12 | ok | click role=button[name="Executar"] | 52 |
| 17 | expect | AC-BGR-39, AC-BGR-12 | ok | "Banco do sistema" found 1× | 110 |
| 18 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "GRANT ALL ON *.* TO 'qa'@'%'" | 13 |
| 19 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-46 | ok | click role=button[name="Executar"] | 44 |
| 20 | wait |  | ok | waited 1500ms | 1506 |
| 21 | snapshot role=tabpanel |  | ok | aria snapshot: 7 lines | 15 |
| 22 | expect role=tabpanel | AC-BGR-39, AC-BGR-46 | ok | text of role=tabpanel (1): "1 2 3 4 5GRANT ALL ON *.* TO 'qa'@'%'ExecutarCtrl + EnterSalvar consultalimite: 500 linhas · 1 MB · 30 s por comandoGRAN…" | 5 |
| 23 | click role=button[name="Liberar escrita"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Liberar escrita"] | 20 |
| 24 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_db_probe" | 144 |
| 25 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 11 |
| 26 | click role=button[name="Liberar por 10 minutos"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Liberar por 10 minutos"] | 49 |
| 27 | wait |  | ok | "Escrita liberada" appeared | 212 |
| 28 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "INSERT INTO notes (text) VALUES ('qa-hospedada-liberado')" | 11 |
| 29 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-09 | ok | click role=button[name="Executar"] | 43 |
| 30 | expect | AC-BGR-39, AC-BGR-09 | ok | role=dialog is visible | 115 |
| 31 | wait |  | ok | waited 800ms | 810 |
| 32 | click css=dialog[open] button:has-text("Executar") | AC-BGR-39, AC-BGR-09 | ok | click css=dialog[open] button:has-text("Executar") | 143 |
| 33 | wait |  | ok | "1 linha alterada" appeared | 4 |
| 34 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT id, text FROM notes WHERE text LIKE 'qa-hospedada%'" | 9 |
| 35 | click role=button[name="Executar"] | AC-BGR-39, AC-BGR-09 | ok | click role=button[name="Executar"] | 50 |
| 36 | expect role=table | AC-BGR-39, AC-BGR-09 | ok | text of role=table (1): "idtext1qa-hospedada-liberado" | 110 |
| 37 | click role=button[name="Voltar ao protegido"] | AC-BGR-39, AC-BGR-08 | ok | click role=button[name="Voltar ao protegido"] | 38 |
| 38 | wait |  | ok | "Protegido · só leitura" appeared | 89 |
| 39 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/workbench/server | 92 |
| 40 | wait |  | ok | "Confirme quem é você para abrir a visão do servidor" appeared | 857 |
| 41 | click role=button[name="Confirmar e abrir"] | AC-BGR-39, AC-BGR-14 | ok | click role=button[name="Confirmar e abrir"] | 29 |
| 42 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 144 |
| 43 | click css=dialog[open] button[type=submit] | AC-BGR-39, AC-BGR-14 | ok | click css=dialog[open] button[type=submit] | 39 |
| 44 | wait css=[data-server-panel="databases"] |  | ok | css=[data-server-panel="databases"] is visible | 207 |
| 45 | expect css=[data-server-panel="databases"] | AC-BGR-39, AC-BGR-15 | ok | text of css=[data-server-panel="databases"] (1): "Bancos de app saem quando o app é desinstalado. Daqui se apagam só os bancos avulsos, e o Play gera um dump antes.Criar …" | 24 |
| 46 | expect | AC-BGR-39, AC-BGR-14 | ok | css=[data-server-database="play_online"] is not visible | 2 |
| 47 | click role=tab[name="Usuários"] | AC-BGR-39, AC-BGR-16 | ok | click role=tab[name="Usuários"] | 41 |
| 48 | wait css=[data-server-panel="users"] |  | ok | css=[data-server-panel="users"] is visible | 4 |
| 49 | expect css=[data-server-panel="users"] | AC-BGR-39, AC-BGR-16 | ok | text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, ::1, localhost. Usuários de app pertencem ao app e saem com ele.Criar u…" | 3 |
| 50 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/workbench/redis | 100 |
| 51 | wait |  | ok | waited 3000ms | 3003 |
| 52 | snapshot css=main |  | ok | aria snapshot: 12 lines | 45 |
| 53 | expect | AC-BGR-35 | ok | role=link[name="Serviços"] >> text=Instalar is not visible | 23 |
| 54 | expect | AC-BGR-35 | ok | role=tab[name="Cache"] is not visible | 3 |
| 55 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/apps/db-probe | 231 |
| 56 | wait |  | ok | "Banco do app" appeared | 67 |
| 57 | click role=button[name="Baixar dump"] | AC-BGR-39, AC-BGR-18 | ok | click role=button[name="Baixar dump"] | 252 |
| 58 | wait |  | ok | "Dump gerado: aioson_app_db_probe-" appeared | 215 |
| 59 | expect | AC-BGR-39, AC-BGR-18 | ok | "/Dump gerado: aioson_app_db_probe-.+\.sql\.gz\. O download começa agora/" found 1× | 5 |
| 60 | wait |  | ok | waited 3000ms | 3012 |
| 61 | goto |  | ok | navigated to https://cliente.127-0-0-1.sslip.io:8443/services | 204 |
| 62 | wait |  | ok | waited 4000ms | 4016 |
| 63 | expect | AC-BGR-39 | ok | role=button[name=/^Instalar/] is not visible | 32 |
| 64 | expect css=main | AC-BGR-39 | ok | text of css=main (1): "ServiçosServiços de plataforma que o painel opera nesta VPS.Servidores de bancoinstalados pelo pacote da distribuição, g…" | 25 |

## Network: 200 requests, 76 failed

