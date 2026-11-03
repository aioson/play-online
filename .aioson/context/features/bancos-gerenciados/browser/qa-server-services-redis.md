# Browser walkthrough — qa-server-services-redis

- Verdict: **PASS** (148/148 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-server-services-redis.json (sha256 b74fa10d6d5d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-server-services-redis.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (11 file(s), 129 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-14 | PASS | 2, 3, 4, 5, 6, 7, 10, 13, 15, 17, 18, 19, 22 |  |
| AC-BGR-15 | PASS | 21, 23, 24, 25, 28, 30, 31, 33, 34, 36, 38, 41, 42, 44, 45, 47, 50 |  |
| AC-BGR-12 | PASS | 22 |  |
| AC-BGR-17 | PASS | 41, 47, 49 |  |
| AC-BGR-16 | PASS | 51, 54 |  |
| AC-BGR-20 | PASS | 57, 58, 59, 60, 61, 62 |  |
| AC-BGR-42 | PASS | 58 |  |
| AC-BGR-25 | PASS | 63 |  |
| AC-BGR-22 | PASS | 64, 67, 68, 69 |  |
| AC-BGR-19 | PASS | 74, 75 |  |
| AC-BGR-44 | PASS | 76, 77 |  |
| AC-BGR-30 | PASS | 77 |  |
| AC-BGR-18 | PASS | 78, 80 |  |
| AC-BGR-32 | PASS | 84, 87, 121, 123 |  |
| AC-BGR-33 | PASS | 88, 98, 100, 102, 104, 105, 106, 107, 111, 114, 124, 125, 127, 129, 132, 134, 147 |  |
| AC-BGR-34 | PASS | 90, 92, 94, 98, 100, 116, 118, 136, 138 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench/server
- Trigger: click role=button[name="Confirmar e abrir"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/queue-probe → 200
- State change: css=[data-server-dialog="drop-database"] is visible; text of css=[data-server-error="typed-name"] (1): "O nome não confere. Digite qa_avulso."; "/Dump salvo: qa_avulso-.+ \(7 dias\)\. Banco apagado\./" found 1×; css=[data-server-database="qa_avulso"] is not visible; text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, localhost. Usuários de app pertencem ao app e saem com ele.Criar usuári…"; text of role=row[name=/^MariaDB · servidor do Play/] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…"; eval → Detalhes; text of role=row[name=/^PostgreSQL/] (1): "PostgreSQL127.0.0.1:5432ativo14.241 banco de app · 8,5 MB de dadosDetalhes"; text of role=row[name=/^MySQL/] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para…"; text of role=row[name=/^Redis · cache/] (1): "Redis · cache127.0.0.1:6379 · LRU, sem persistênciaativo6.0.161 de 256 MBDetalhes"; text of role=row[name=/^Redis · fila/] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoativo6.0.161 de 256 MBDetalhes"; text=Pede atenção is not visible; text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…"; text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…"; text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…"; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"; role=button[name="Aplicar migrations"] is disabled; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"; "/Dump gerado: aioson_app_queue_probe-.+\.dump\. O download começa agora/" found 1×; text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosProtegido…"; role=button[name="Esvaziar queue-probe: neste servidor"] is disabled; text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosProtegido…"; text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS *
(recusado) KEYS não roda pela ban…"; "Libere a escrita antes de esvaziar o servidor." found 1×; role=dialog is not visible; role=dialog is visible; role=button[name="Esvaziar queue-probe: neste servidor"] is enabled; text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS *
(recusado) KEYS não roda pela ban…"; text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosEscrita l…"; role=dialog is visible; text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS *
(recusado) KEYS não roda pela ban…"; role=dialog is visible; role=button[name="Esvaziar queue-probe: neste servidor"] is disabled
- Visible result: css=main contains "1 banco e 1 usuário neste servidor"; hidden: css=[data-server-panel="databases"]; visible: role=tab[name="MariaDB do Play"][selected]; visible: role=tab[name="PostgreSQL 14.24"]; visible: role=dialog; hidden: css=[data-server-panel="databases"]; visible: role=timer[name="Tempo restante da confirmação"]; visible: role=tab[name="Bancos"]; visible: role=tab[name="Usuários"]; css=[data-server-panel="databases"] contains "aioson_app_db_probe"; hidden: css=[data-server-database="aioson_play_online"]; visible: css=[data-server-dialog="app-database"]; visible: css=[data-server-confirm="go-to-app"]; css=[data-server-error="database-name"] contains "Use só minúsculas, números e _, começando com letra."; css=[data-server-error="database-name"] contains "Esse nome é reservado ao sistema."; css=[data-server-database="qa_avulso"] contains "sem app"; visible: css=[data-server-dialog="drop-database"]; css=[data-server-error="typed-name"] contains "O nome não confere"; page shows "/Dump salvo: qa_avulso-.+ \(7 dias\)\. Banco apagado\./"; hidden: css=[data-server-database="qa_avulso"]; css=[data-server-panel="users"] contains "usuário do app db-probe"; role=row[name=/^MariaDB · servidor do Play/] contains "10.6.23"; role=row[name=/^PostgreSQL/] contains "14.24"; role=row[name=/^MySQL/] contains "não se aplica"; role=row[name=/^Redis · cache/] contains "de 256 MB"; role=row[name=/^Redis · fila/] contains "de 256 MB"; hidden: text=Pede atenção; role=dialog contains "127.0.0.1:5432"; role=dialog contains "/var/lib/postgresql/14/main"; role=dialog contains "queue-probe"; css=main contains "1 aplicada · nenhuma pendente"; disabled: role=button[name="Aplicar migrations"]; css=main contains "queue-probe (ACL, só o prefixo)"; css=main contains "PROJECT_REDIS_KEY_PREFIX"; page shows "/Dump gerado: aioson_app_queue_probe-.+\.dump\. O download começa agora/"; css=main contains "/esperando|falh/"; disabled: role=button[name="Esvaziar queue-probe: neste servidor"]; css=main contains "SCAN"; role=region[name=/^Console/] contains "SET escreve. Libere a escrita no topo para rodar."; page shows "Libere a escrita antes de esvaziar o servidor."; hidden: role=dialog; visible: role=dialog; enabled: role=button[name="Esvaziar queue-probe: neste servidor"]; role=region[name=/^Console/] contains "OK"; css=main contains "valor-qa"; visible: role=dialog; role=region[name=/^Console/] contains "valor-qa"; visible: role=dialog; disabled: role=button[name="Esvaziar queue-probe: neste servidor"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench/server | 277 |
| 1 | wait |  | ok | "Confirme quem é você para abrir a visão do servidor" appeared | 877 |
| 2 | expect css=main | AC-BGR-14 | ok | text of css=main (1): "BancadaVisão do servidorVisão do servidorBancos e usuários do servidor, com as permissões de cada um. Os bancos do paine…" | 33 |
| 3 | expect | AC-BGR-14 | ok | css=[data-server-panel="databases"] is not visible | 4 |
| 4 | expect | AC-BGR-14 | ok | role=tab[name="MariaDB do Play"][selected] is visible | 8 |
| 5 | expect | AC-BGR-14 | ok | role=tab[name="PostgreSQL 14.24"] is visible | 4 |
| 6 | click role=button[name="Confirmar e abrir"] | AC-BGR-14 | ok | click role=button[name="Confirmar e abrir"] | 35 |
| 7 | expect | AC-BGR-14 | ok | role=dialog is visible | 116 |
| 8 | snapshot role=dialog |  | ok | aria snapshot: 9 lines | 16 |
| 9 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 13 |
| 10 | click css=dialog[open] button[type=submit] | AC-BGR-14 | ok | click css=dialog[open] button[type=submit] | 55 |
| 11 | wait |  | ok | waited 3000ms | 3006 |
| 12 | snapshot role=dialog |  | ok | aria snapshot: 9 lines | 12 |
| 13 | expect | AC-BGR-14 | ok | css=[data-server-panel="databases"] is not visible | 2 |
| 14 | fill label=Sua senha da conta aioson.com |  | ok | filled label=Sua senha da conta aioson.com with (masked) | 16 |
| 15 | click css=dialog[open] button[type=submit] | AC-BGR-14 | ok | click css=dialog[open] button[type=submit] | 40 |
| 16 | wait css=[data-server-panel="databases"] |  | ok | css=[data-server-panel="databases"] is visible | 208 |
| 17 | expect | AC-BGR-14 | ok | role=timer[name="Tempo restante da confirmação"] is visible | 3 |
| 18 | expect | AC-BGR-14 | ok | role=tab[name="Bancos"] is visible | 6 |
| 19 | expect | AC-BGR-14 | ok | role=tab[name="Usuários"] is visible | 4 |
| 20 | snapshot css=[data-server-panel="databases"] |  | ok | aria snapshot: 3 lines | 13 |
| 21 | expect css=[data-server-panel="databases"] | AC-BGR-15 | ok | text of css=[data-server-panel="databases"] (1): "Bancos de app saem quando o app é desinstalado. Daqui se apagam só os bancos avulsos, e o Play gera um dump antes.Criar …" | 112 |
| 22 | expect | AC-BGR-14, AC-BGR-12 | ok | css=[data-server-database="aioson_play_online"] is not visible | 5 |
| 23 | click role=button[name="Apagar o banco aioson_app_db_probe"] | AC-BGR-15 | ok | click role=button[name="Apagar o banco aioson_app_db_probe"] | 41 |
| 24 | expect | AC-BGR-15 | ok | css=[data-server-dialog="app-database"] is visible | 3 |
| 25 | expect | AC-BGR-15 | ok | css=[data-server-confirm="go-to-app"] is visible | 4 |
| 26 | press |  | ok | pressed Escape | 10 |
| 27 | wait |  | ok | waited 500ms | 501 |
| 28 | click css=[data-server-action="create-database"] | AC-BGR-15 | ok | click css=[data-server-action="create-database"] | 47 |
| 29 | fill label=Nome do banco |  | ok | filled label=Nome do banco with "QA-Avulso" | 11 |
| 30 | click css=[data-server-confirm="create-database"] | AC-BGR-15 | ok | click css=[data-server-confirm="create-database"] | 50 |
| 31 | expect css=[data-server-error="database-name"] | AC-BGR-15 | ok | text of css=[data-server-error="database-name"] (1): "Use só minúsculas, números e _, começando com letra." | 5 |
| 32 | fill label=Nome do banco |  | ok | filled label=Nome do banco with "mysql" | 11 |
| 33 | click css=[data-server-confirm="create-database"] | AC-BGR-15 | ok | click css=[data-server-confirm="create-database"] | 46 |
| 34 | expect css=[data-server-error="database-name"] | AC-BGR-15 | ok | text of css=[data-server-error="database-name"] (1): "Esse nome é reservado ao sistema." | 8 |
| 35 | fill label=Nome do banco |  | ok | filled label=Nome do banco with "qa_avulso" | 10 |
| 36 | click css=[data-server-confirm="create-database"] | AC-BGR-15 | ok | click css=[data-server-confirm="create-database"] | 51 |
| 37 | wait css=[data-server-database="qa_avulso"] |  | ok | css=[data-server-database="qa_avulso"] is visible | 315 |
| 38 | expect css=[data-server-database="qa_avulso"] | AC-BGR-15 | ok | text of css=[data-server-database="qa_avulso"] (1): "qa_avulsosem app0 B0Apagar" | 8 |
| 39 | reload |  | ok | reloaded | 129 |
| 40 | wait css=[data-server-database="qa_avulso"] |  | ok | css=[data-server-database="qa_avulso"] is visible | 873 |
| 41 | click role=button[name="Apagar o banco qa_avulso"] | AC-BGR-15, AC-BGR-17 | ok | click role=button[name="Apagar o banco qa_avulso"] | 78 |
| 42 | expect | AC-BGR-15 | ok | css=[data-server-dialog="drop-database"] is visible | 5 |
| 43 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "qa_errado" | 19 |
| 44 | click css=[data-server-confirm="drop-database"] | AC-BGR-15 | ok | click css=[data-server-confirm="drop-database"] | 68 |
| 45 | expect css=[data-server-error="typed-name"] | AC-BGR-15 | ok | text of css=[data-server-error="typed-name"] (1): "O nome não confere. Digite qa_avulso." | 81 |
| 46 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "qa_avulso" | 19 |
| 47 | click css=[data-server-confirm="drop-database"] | AC-BGR-15, AC-BGR-17 | ok | click css=[data-server-confirm="drop-database"] | 64 |
| 48 | wait |  | ok | "Banco apagado" appeared | 199 |
| 49 | expect | AC-BGR-17 | ok | "/Dump salvo: qa_avulso-.+ \(7 dias\)\. Banco apagado\./" found 1× | 4 |
| 50 | expect | AC-BGR-15 | ok | css=[data-server-database="qa_avulso"] is not visible | 2 |
| 51 | click role=tab[name="Usuários"] | AC-BGR-16 | ok | click role=tab[name="Usuários"] | 49 |
| 52 | wait css=[data-server-panel="users"] |  | ok | css=[data-server-panel="users"] is visible | 8 |
| 53 | snapshot css=[data-server-panel="users"] |  | ok | aria snapshot: 15 lines | 15 |
| 54 | expect css=[data-server-panel="users"] | AC-BGR-16 | ok | text of css=[data-server-panel="users"] (1): "Todo usuário criado aqui entra só por 127.0.0.1, localhost. Usuários de app pertencem ao app e saem com ele.Criar usuári…" | 5 |
| 55 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 258 |
| 56 | wait role=table[name="Servidores de banco"] |  | ok | role=table[name="Servidores de banco"] is visible | 77 |
| 57 | expect role=row[name=/^MariaDB · servidor do Play/] | AC-BGR-20 | ok | text of role=row[name=/^MariaDB · servidor do Play/] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…" | 37 |
| 58 | eval | AC-BGR-20, AC-BGR-42 | ok | eval → Detalhes | 3 |
| 59 | expect role=row[name=/^PostgreSQL/] | AC-BGR-20 | ok | text of role=row[name=/^PostgreSQL/] (1): "PostgreSQL127.0.0.1:5432ativo14.241 banco de app · 8,5 MB de dadosDetalhes" | 7 |
| 60 | expect role=row[name=/^MySQL/] | AC-BGR-20 | ok | text of role=row[name=/^MySQL/] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para…" | 5 |
| 61 | expect role=row[name=/^Redis · cache/] | AC-BGR-20 | ok | text of role=row[name=/^Redis · cache/] (1): "Redis · cache127.0.0.1:6379 · LRU, sem persistênciaativo6.0.161 de 256 MBDetalhes" | 9 |
| 62 | expect role=row[name=/^Redis · fila/] | AC-BGR-20 | ok | text of role=row[name=/^Redis · fila/] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoativo6.0.161 de 256 MBDetalhes" | 6 |
| 63 | expect | AC-BGR-25 | ok | text=Pede atenção is not visible | 4 |
| 64 | click role=button[name="Detalhes de PostgreSQL"] | AC-BGR-22 | ok | click role=button[name="Detalhes de PostgreSQL"] | 41 |
| 65 | wait |  | ok | waited 2500ms | 2512 |
| 66 | snapshot role=dialog |  | ok | aria snapshot: 21 lines | 19 |
| 67 | expect role=dialog | AC-BGR-22 | ok | text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…" | 4 |
| 68 | expect role=dialog | AC-BGR-22 | ok | text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…" | 3 |
| 69 | expect role=dialog | AC-BGR-22 | ok | text of role=dialog (1): "PostgreSQLservidor de banco · 127.0.0.1:5432Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresq…" | 3 |
| 70 | press |  | ok | pressed Escape | 12 |
| 71 | wait |  | ok | waited 800ms | 808 |
| 72 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 166 |
| 73 | wait |  | ok | "Banco do app" appeared | 50 |
| 74 | expect css=main | AC-BGR-19 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 33 |
| 75 | expect | AC-BGR-19 | ok | role=button[name="Aplicar migrations"] is disabled | 15 |
| 76 | expect css=main | AC-BGR-44 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 7 |
| 77 | expect css=main | AC-BGR-44, AC-BGR-30 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #18AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 5 |
| 78 | click role=button[name="Baixar dump"] | AC-BGR-18 | ok | click role=button[name="Baixar dump"] | 303 |
| 79 | wait |  | ok | "Dump gerado: aioson_app_queue_probe-" appeared | 210 |
| 80 | expect | AC-BGR-18 | ok | "/Dump gerado: aioson_app_queue_probe-.+\.dump\. O download começa agora/" found 1× | 4 |
| 81 | wait |  | ok | waited 3000ms | 3016 |
| 82 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench/redis | 143 |
| 83 | wait |  | ok | "Prefixo do app" appeared | 63 |
| 84 | click role=tab[name="Fila"] | AC-BGR-32 | ok | click role=tab[name="Fila"] | 83 |
| 85 | wait |  | ok | waited 2500ms | 2507 |
| 86 | snapshot css=main |  | ok | aria snapshot: 50 lines | 26 |
| 87 | expect css=main | AC-BGR-32 | ok | text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosProtegido…" | 30 |
| 88 | expect | AC-BGR-33 | ok | role=button[name="Esvaziar queue-probe: neste servidor"] is disabled | 6 |
| 89 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "KEYS *" | 16 |
| 90 | press role=textbox[name="Comando Redis"] | AC-BGR-34 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 19 |
| 91 | wait |  | ok | waited 1500ms | 1514 |
| 92 | expect css=main | AC-BGR-34 | ok | text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosProtegido…" | 6 |
| 93 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "GET outro-app:segredo" | 14 |
| 94 | press role=textbox[name="Comando Redis"] | AC-BGR-34 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 16 |
| 95 | wait |  | ok | waited 1500ms | 1510 |
| 96 | snapshot role=region[name=/^Console/] |  | ok | aria snapshot: 6 lines | 10 |
| 97 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "SET qa 1" | 16 |
| 98 | press role=textbox[name="Comando Redis"] | AC-BGR-34, AC-BGR-33 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 18 |
| 99 | wait |  | ok | waited 1500ms | 1507 |
| 100 | expect role=region[name=/^Console/] | AC-BGR-34, AC-BGR-33 | ok | text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS * (recusado) KEYS não roda pela ban…" | 9 |
| 101 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "FLUSHALL" | 13 |
| 102 | press role=textbox[name="Comando Redis"] | AC-BGR-33 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 17 |
| 103 | wait |  | ok | waited 1500ms | 1514 |
| 104 | expect | AC-BGR-33 | ok | "Libere a escrita antes de esvaziar o servidor." found 1× | 4 |
| 105 | expect | AC-BGR-33 | ok | role=dialog is not visible | 3 |
| 106 | click css=[data-redis-action="unlock"] | AC-BGR-33 | ok | click css=[data-redis-action="unlock"] | 34 |
| 107 | expect | AC-BGR-33 | ok | role=dialog is visible | 119 |
| 108 | snapshot role=dialog |  | ok | aria snapshot: 12 lines | 13 |
| 109 | fill css=dialog[open] input:not([type=password]) |  | ok | filled css=dialog[open] input:not([type=password]) with (masked) | 12 |
| 110 | fill css=dialog[open] input[type=password] |  | ok | filled css=dialog[open] input[type=password] with (masked) | 9 |
| 111 | click css=dialog[open] button[type=submit] | AC-BGR-33 | ok | click css=dialog[open] button[type=submit] | 54 |
| 112 | wait |  | ok | waited 3000ms | 3011 |
| 113 | snapshot css=main |  | ok | aria snapshot: 51 lines (preview 40) | 15 |
| 114 | expect | AC-BGR-33 | ok | role=button[name="Esvaziar queue-probe: neste servidor"] is enabled | 4 |
| 115 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "SET qa valor-qa" | 12 |
| 116 | press role=textbox[name="Comando Redis"] | AC-BGR-34 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 16 |
| 117 | wait |  | ok | waited 1500ms | 1511 |
| 118 | expect role=region[name=/^Console/] | AC-BGR-34 | ok | text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS * (recusado) KEYS não roda pela ban…" | 5 |
| 119 | fill role=searchbox[name="Buscar chave"] |  | ok | filled role=searchbox[name="Buscar chave"] with (masked) | 13 |
| 120 | wait |  | ok | waited 2000ms | 2016 |
| 121 | click role=button[name=/^queue-probe:qa string/] | AC-BGR-32 | ok | click role=button[name=/^queue-probe:qa string/] | 46 |
| 122 | wait |  | ok | waited 1500ms | 1512 |
| 123 | expect css=main | AC-BGR-32 | ok | text of css=main (1): "BancadaRedisRedisChaves dos apps nos servidores de cache e fila. Cada app só enxerga o próprio prefixo.ServiçosEscrita l…" | 5 |
| 124 | click css=[data-redis-action="delete-key"] | AC-BGR-33 | ok | click css=[data-redis-action="delete-key"] | 59 |
| 125 | expect | AC-BGR-33 | ok | role=dialog is visible | 3 |
| 126 | wait |  | ok | waited 1000ms | 1014 |
| 127 | click css=[data-redis-confirm="delete"] | AC-BGR-33 | ok | click css=[data-redis-confirm="delete"] | 63 |
| 128 | wait |  | ok | "O valor fica guardado por 10 s para desfazer." appeared | 103 |
| 129 | click xpath=//*[@data-toasts]//button[normalize-space()='Desfazer'… | AC-BGR-33 | ok | click xpath=//*[@data-toasts]//button[normalize-space()='Desfazer'] | 59 |
| 130 | wait |  | ok | "Chave queue-probe:qa de volta." appeared | 93 |
| 131 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "GET qa" | 15 |
| 132 | press role=textbox[name="Comando Redis"] | AC-BGR-33 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 17 |
| 133 | wait |  | ok | waited 1500ms | 1505 |
| 134 | expect role=region[name=/^Console/] | AC-BGR-33 | ok | text of role=region[name=/^Console/] (1): "Console · comandos de leitura, e de escrita com a escrita liberadaqueue-probe:› KEYS * (recusado) KEYS não roda pela ban…" | 5 |
| 135 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "FLUSHALL" | 14 |
| 136 | press role=textbox[name="Comando Redis"] | AC-BGR-34 | ok | pressed Enter on role=textbox[name="Comando Redis"] | 16 |
| 137 | wait |  | ok | waited 1500ms | 1514 |
| 138 | expect | AC-BGR-34 | ok | role=dialog is visible | 5 |
| 139 | snapshot role=dialog |  | ok | aria snapshot: 9 lines | 15 |
| 140 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 72 |
| 141 | wait |  | ok | waited 800ms | 808 |
| 142 | fill role=textbox[name="Comando Redis"] |  | ok | filled role=textbox[name="Comando Redis"] with "DEL qa" | 8 |
| 143 | press role=textbox[name="Comando Redis"] |  | ok | pressed Enter on role=textbox[name="Comando Redis"] | 15 |
| 144 | wait |  | ok | waited 1500ms | 1502 |
| 145 | click css=[data-redis-action="lock"] |  | ok | click css=[data-redis-action="lock"] | 71 |
| 146 | wait |  | ok | waited 1500ms | 1503 |
| 147 | expect | AC-BGR-33 | ok | role=button[name="Esvaziar queue-probe: neste servidor"] is disabled | 5 |

## Network: 200 requests, 82 failed

