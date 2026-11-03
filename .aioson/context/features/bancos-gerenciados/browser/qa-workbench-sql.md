# Browser walkthrough — qa-workbench-sql

- Verdict: **PASS** (93/93 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-workbench-sql.json (sha256 e23a7287f72b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-workbench-sql.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (11 file(s), 119 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-06 | PASS | 3, 4, 10, 11 |  |
| AC-BGR-19 | PASS | 4 |  |
| AC-BGR-01 | PASS | 6, 7, 8, 10 |  |
| AC-BGR-12 | PASS | 8, 9, 25, 26 |  |
| AC-BGR-07 | PASS | 10, 12, 22, 23, 86, 87 |  |
| AC-BGR-43 | PASS | 13, 16 |  |
| AC-BGR-03 | PASS | 18, 37, 38, 40, 41 |  |
| AC-BGR-46 | PASS | 28, 31 |  |
| AC-BGR-02 | PASS | 33 |  |
| AC-BGR-08 | PASS | 42, 43, 47, 50, 56, 58, 60, 61, 82, 84 |  |
| AC-BGR-36 | PASS | 53, 56, 58 |  |
| AC-BGR-09 | PASS | 63, 64, 66, 69, 70, 72, 73, 74, 77 |  |
| AC-BGR-04 | PASS | 89, 91 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-app-database-action="workbench"]
- Real boundary: POST /api/workbench/execute -> 200: answered 200; POST /api/workbench/execute -> 200: answered 200; POST /api/workbench/execute -> 200: answered 200
- State change: eval → cleared
- Visible result: url contains "/workbench?db=app%3Adb-probe"; role=complementary[name="Bancos que o Play conhece"] contains "Servidor do Play · MariaDB 10.6.23"; role=complementary[name="Bancos que o Play conhece"] contains "PostgreSQL · instalado pelo Play"; role=complementary[name="Bancos que o Play conhece"] contains "Ocultos: aioson_play_online, aioson_auth"; hidden: role=button[name=/^mysql /]; visible: role=button[name="aioson_app_db_probe app db-probe Protegido"][expanded]; visible: role=tab[name=/notes/][selected]; role=region[name="Bancada"] contains "Protegido · só leitura"; role=complementary[name="Bancos que o Play conhece"] contains "varchar(500)"; page shows "/UPDATE recusado: o banco está protegido/"; page shows "Banco do sistema"; role=tabpanel contains "Visão do servidor"; page shows "A consulta não trouxe linhas"; page shows "/doesn't exist/"; visible: role=dialog; role=region[name="Bancada"] contains "Protegido · só leitura"; role=region[name="Bancada"] contains "Protegido · só leitura"; role=region[name="Bancada"] contains "/Escrita liberada/"; role=region[name="Bancada"] contains "/(10|9):[0-5][0-9]/"; visible: role=dialog; role=tabpanel contains "primeira (grade)"; visible: role=dialog; role=tabpanel contains "/1 linha/"; role=region[name="Bancada"] contains "Protegido · só leitura"; page shows "/DELETE recusado: o banco está protegido/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 295 |
| 1 | eval |  | ok | eval → cleared | 16 |
| 2 | reload |  | ok | reloaded | 215 |
| 3 | click css=[data-app-database-action="workbench"] | AC-BGR-06 | ok | click css=[data-app-database-action="workbench"] | 133 |
| 4 | expect | AC-BGR-06, AC-BGR-19 | ok | url is https://play.127-0-0-1.sslip.io/workbench | 202 |
| 5 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 27 |
| 6 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-01 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probeLendo as tabelas…PostgreSQL · instalado pelo Playaioson…" | 42 |
| 7 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-01 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probenotes~9_prisma_migrations~0PostgreSQL · instalado pelo …" | 29 |
| 8 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-01, AC-BGR-12 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probenotes~9_prisma_migrations~0PostgreSQL · instalado pelo …" | 14 |
| 9 | expect | AC-BGR-12 | ok | role=button[name=/^mysql /] is not visible | 12 |
| 10 | expect | AC-BGR-01, AC-BGR-06, AC-BGR-07 | ok | role=button[name="aioson_app_db_probe app db-probe Protegido"][expanded] is visible | 6 |
| 11 | expect | AC-BGR-06 | ok | role=tab[name=/notes/][selected] is visible | 15 |
| 12 | expect role=region[name="Bancada"] | AC-BGR-07 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 6 |
| 13 | click role=button[name="Colunas, chaves e índices de notes"] | AC-BGR-43 | ok | click role=button[name="Colunas, chaves e índices de notes"] | 59 |
| 14 | wait |  | ok | waited 1500ms | 1512 |
| 15 | snapshot role=complementary[name="Bancos que o Play conhece"] |  | ok | aria snapshot: 31 lines | 16 |
| 16 | expect role=complementary[name="Bancos que o Play conhece"] | AC-BGR-43 | ok | text of role=complementary[name="Bancos que o Play conhece"] (1): "Servidor do Play · MariaDB 10.6.23aioson_app_db_probeapp db-probenotes~9Colunasidint(11)não nulotextvarchar(500)não nulo…" | 6 |
| 17 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT COUNT(*) AS total FROM notes" | 17 |
| 18 | click role=button[name="Executar"] | AC-BGR-03 | ok | click role=button[name="Executar"] | 145 |
| 19 | wait |  | ok | "total" appeared | 6 |
| 20 | snapshot role=tabpanel |  | ok | aria snapshot: 14 lines | 10 |
| 21 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "UPDATE notes SET text = 'qa-protegido' WHERE id = 1" | 13 |
| 22 | click role=button[name="Executar"] | AC-BGR-07 | ok | click role=button[name="Executar"] | 160 |
| 23 | expect | AC-BGR-07 | ok | "/UPDATE recusado: o banco está protegido/" found 1× | 4 |
| 24 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT user, host FROM mysql.user" | 15 |
| 25 | click role=button[name="Executar"] | AC-BGR-12 | ok | click role=button[name="Executar"] | 54 |
| 26 | expect | AC-BGR-12 | ok | "Banco do sistema" found 1× | 117 |
| 27 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "CREATE DATABASE qa_nao_deve_existir" | 13 |
| 28 | click role=button[name="Executar"] | AC-BGR-46 | ok | click role=button[name="Executar"] | 52 |
| 29 | wait |  | ok | waited 1500ms | 1508 |
| 30 | snapshot role=tabpanel |  | ok | aria snapshot: 7 lines | 11 |
| 31 | expect role=tabpanel | AC-BGR-46 | ok | text of role=tabpanel (1): "1 2 3 4 5CREATE DATABASE qa_nao_deve_existirExecutarCtrl + EnterSalvar consultalimite: 500 linhas · 1 MB · 30 s por coma…" | 5 |
| 32 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT 1; SELECT 2" | 16 |
| 33 | click role=button[name="Executar"] | AC-BGR-02 | ok | click role=button[name="Executar"] | 45 |
| 34 | wait |  | ok | waited 1500ms | 1500 |
| 35 | snapshot role=tabpanel |  | ok | aria snapshot: 7 lines | 9 |
| 36 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT * FROM notes WHERE id < 0" | 14 |
| 37 | click role=button[name="Executar"] | AC-BGR-03 | ok | click role=button[name="Executar"] | 46 |
| 38 | expect | AC-BGR-03 | ok | "A consulta não trouxe linhas" found 1× | 121 |
| 39 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT * FROM tabela_que_nao_existe" | 15 |
| 40 | click role=button[name="Executar"] | AC-BGR-03 | ok | click role=button[name="Executar"] | 45 |
| 41 | expect | AC-BGR-03 | ok | "/doesn't exist/" found 1× | 112 |
| 42 | click role=button[name="Liberar escrita"] | AC-BGR-08 | ok | click role=button[name="Liberar escrita"] | 50 |
| 43 | expect | AC-BGR-08 | ok | role=dialog is visible | 122 |
| 44 | snapshot role=dialog |  | ok | aria snapshot: 12 lines | 12 |
| 45 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_errado" | 16 |
| 46 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 15 |
| 47 | click role=button[name="Liberar por 10 minutos"] | AC-BGR-08 | ok | click role=button[name="Liberar por 10 minutos"] | 57 |
| 48 | wait |  | ok | waited 1500ms | 1505 |
| 49 | snapshot role=dialog |  | ok | aria snapshot: 14 lines | 8 |
| 50 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 5 |
| 51 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_db_probe" | 12 |
| 52 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 14 |
| 53 | click role=button[name="Liberar por 10 minutos"] | AC-BGR-36 | ok | click role=button[name="Liberar por 10 minutos"] | 56 |
| 54 | wait |  | ok | waited 3000ms | 3003 |
| 55 | snapshot role=dialog |  | ok | aria snapshot: 13 lines | 10 |
| 56 | expect role=region[name="Bancada"] | AC-BGR-08, AC-BGR-36 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 13 |
| 57 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 15 |
| 58 | click role=button[name="Liberar por 10 minutos"] | AC-BGR-08, AC-BGR-36 | ok | click role=button[name="Liberar por 10 minutos"] | 56 |
| 59 | wait |  | ok | "Escrita liberada" appeared | 111 |
| 60 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 5 |
| 61 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 4 |
| 62 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "UPDATE notes SET text = 'qa-confirmado' WHERE id = 1" | 15 |
| 63 | click role=button[name="Executar"] | AC-BGR-09 | ok | click role=button[name="Executar"] | 58 |
| 64 | expect | AC-BGR-09 | ok | role=dialog is visible | 107 |
| 65 | snapshot role=dialog |  | ok | aria snapshot: 6 lines | 10 |
| 66 | click role=button[name="Cancelar"] | AC-BGR-09 | ok | click role=button[name="Cancelar"] | 40 |
| 67 | wait |  | ok | waited 1000ms | 1009 |
| 68 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT text FROM notes WHERE id = 1" | 15 |
| 69 | click role=button[name="Executar"] | AC-BGR-09 | ok | click role=button[name="Executar"] | 42 |
| 70 | expect role=tabpanel | AC-BGR-09 | ok | text of role=tabpanel (1): "1 2 3 4 5SELECT text FROM notes WHERE id = 1ExecutarCtrl + EnterSalvar consultalimite: 500 linhas · 1 MB · 30 s por coma…" | 120 |
| 71 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "UPDATE notes SET text = 'qa-confirmado' WHERE id = 1" | 11 |
| 72 | click role=button[name="Executar"] | AC-BGR-09 | ok | click role=button[name="Executar"] | 52 |
| 73 | expect | AC-BGR-09 | ok | role=dialog is visible | 122 |
| 74 | click css=dialog[open] button:has-text("Executar") | AC-BGR-09 | ok | click css=dialog[open] button:has-text("Executar") | 152 |
| 75 | wait |  | ok | waited 2000ms | 2003 |
| 76 | snapshot role=tabpanel |  | ok | aria snapshot: 7 lines | 11 |
| 77 | expect role=tabpanel | AC-BGR-09 | ok | text of role=tabpanel (1): "1 2 3 4 5UPDATE notes SET text = 'qa-confirmado' WHERE id = 1ExecutarCtrl + EnterSalvar consultalimite: 500 linhas · 1 M…" | 5 |
| 78 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "UPDATE notes SET text = 'primeira (grade)' WHERE id = 1" | 14 |
| 79 | click role=button[name="Executar"] |  | ok | click role=button[name="Executar"] | 43 |
| 80 | click css=dialog[open] button:has-text("Executar") |  | ok | click css=dialog[open] button:has-text("Executar") | 149 |
| 81 | wait |  | ok | waited 2000ms | 2016 |
| 82 | click role=button[name="Voltar ao protegido"] | AC-BGR-08 | ok | click role=button[name="Voltar ao protegido"] | 57 |
| 83 | wait |  | ok | waited 1000ms | 1008 |
| 84 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 5 |
| 85 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "DELETE FROM notes WHERE id = 1" | 29 |
| 86 | click role=button[name="Executar"] | AC-BGR-07 | ok | click role=button[name="Executar"] | 54 |
| 87 | expect | AC-BGR-07 | ok | "/DELETE recusado: o banco está protegido/" found 1× | 120 |
| 88 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT id, text FROM notes ORDER BY id" | 13 |
| 89 | click role=button[name="Executar"] | AC-BGR-04 | ok | click role=button[name="Executar"] | 46 |
| 90 | wait |  | ok | "primeira (grade)" appeared | 99 |
| 91 | click role=button[name="Exportar CSV"] | AC-BGR-04 | ok | click role=button[name="Exportar CSV"] | 259 |
| 92 | wait |  | ok | waited 1500ms | 1512 |

## Network: 94 requests, 24 failed

