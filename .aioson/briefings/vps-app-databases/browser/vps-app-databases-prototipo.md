# Browser walkthrough — vps-app-databases-prototipo

- Verdict: **PASS** (102/102 steps executed ok)
- Target: file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html (file, scope prototype)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/briefings/vps-app-databases/walkthrough-prototipo.json (sha256 0e884f744aa7)
- Replay: `aioson browser:run . --script=.aioson/briefings/vps-app-databases/walkthrough-prototipo.json --file=.aioson/briefings/vps-app-databases/prototype.html --slug=vps-app-databases --prototype`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| PROM-01 | PASS | 2, 14, 15, 87, 88, 89 |  |
| PROM-10 | PASS | 4, 16 |  |
| PROM-02 | PASS | 6, 19, 20, 23, 27, 28, 34, 35, 36, 38 |  |
| PROM-03 | PASS | 8, 39, 40, 41, 42, 44, 45, 46, 49, 51, 53, 71, 72, 73, 76, 99, 100, 101 |  |
| PROM-04 | PASS | 8, 54, 55, 56, 59, 61, 62, 64 |  |
| PROM-08 | PASS | 10, 78, 79, 80, 83, 84 |  |
| PROM-09 | PASS | 17, 18, 81, 82 |  |
| PROM-11 | PASS | 18, 55, 69 |  |
| PROM-12 | PASS | 62, 66 |  |
| PROM-05 | PASS | 91, 95, 96 |  |
| PROM-06 | PASS | 91, 93 |  |

## Production-path smoke (derived)

- Entry: file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html
- Trigger: click role=button[name="Próximo"]
- Real boundary: (no boundary step proven)
- State change: role=button[name=/Teste CRUD.*PostgreSQL 16/] is visible; role=button[name=/Loja Sabor.*MySQL 8\.4/] is visible; "Fechado. Nenhuma porta aberta" found 1×; "Mexer nele pode tirar o painel do ar" found 1×; text of css=table.grade (1): "idtitledonecreated_at1Comprar pãotrue2026-11-30 18:022Ligar para a contadorafalse2026-11-30 18:053Revisar o orçamentofal…"; "Este banco está em somente leitura" found 1×; "Escrita liberada por você" found 1×; "1 alteração ainda não aplicada" found 1×; text of css=table.grade (1): "idtitledonecreated_at1Comprar pãotrue2026-11-30 18:022Ligar para a contadorafalse2026-11-30 18:053Revisar o orçamentofal…"; "Somente leitura. Para corrigir um dado" found 1×; "cópias guardadas por 7 dias" found 1×; "Copiando o banco" found 1×; text of css=[data-aioson-id="lista-copias"] (1): "01/12 14:20feita por você2,1 MBBaixarRestaurar01/12 14:02feita por você2,1 MBBaixarRestaurar30/11 09:15antes de uma atua…"; "O app fica fora do ar durante a restauração" found 1×; "voltou para 30/11 09:15" found 1×; text of css=[data-aioson-id="lista-copias"] (1): "01/12 14:30antes de restaurar2,1 MBBaixarRestaurar01/12 14:20feita por você2,1 MBBaixarRestaurar01/12 14:02feita por voc…"; "o usuário do app é o administrador deste banco" found 1×; "Código errado" found 1×; "Ela aparece só desta vez" found 1×; "q7Vd-Lr2x-9Kp4-Tm8w" found 1×; text=q7Vd-Lr2x-9Kp4-Tm8w is not visible; role=button[name="Trocar senha"] is disabled; "Ela fica aqui até você apagar" found 1×; text of css=[data-aioson-id="removidos"] (1): "Loja AntigaPostgreSQL 16removido em 27/11 16:403,4 MBBaixarApagar"; "Nenhuma cópia de app removido" found 1×; "Esta VPS roda tudo em contêineres" found 1×; text of css=[data-aioson-id="plataforma"] (1): "Plataformamantém o painel no ar · não é dos seus appsServiçoEstadoMemóriaOnde e por quêProxy (Caddy)no ar38 MBRecebe as …"; "Parado: ainda não tem domínio" found 1×; "o dono não tem credencial dele" found 1×; text of css=[data-aioson-id="apps-serv"] (1): "Appscada app com o contêiner dele, o banco e o RedisParteEstadoMemóriaDetalheTeste CRUDno ar70 MBteste.aioson.combancono…"; "Banco do app (contêiner) · PostgreSQL 16" found 1×; role=heading[name="Teste CRUD · PostgreSQL 16"] is visible; "127.0.0.1" found 1×; "gerenciador de bancos já conectado" found 1×; "Só o dono do painel restaura uma cópia" found 1×; role=button[name="Restaurar"] count = 0
- Visible result: page shows "Os bancos dos seus apps"; page shows "Por onde o banco pode ser alcançado"; page shows "Consulte e corrija dados"; page shows "Cópias e credencial"; page shows "O que roda na VPS"; hidden: css=#tour; visible: role=button[name=/Teste CRUD.*PostgreSQL 16/]; visible: role=button[name=/Loja Sabor.*MySQL 8\.4/]; page shows "Fechado. Nenhuma porta aberta"; page shows "Mexer nele pode tirar o painel do ar"; css=table.grade contains "Comprar pão"; page shows "Este banco está em somente leitura"; page shows "Escrita liberada por você"; page shows "1 alteração ainda não aplicada"; css=table.grade contains "Pagar o aluguel"; page shows "Somente leitura. Para corrigir um dado"; page shows "cópias guardadas por 7 dias"; page shows "Copiando o banco"; css=[data-aioson-id="lista-copias"] contains "01/12 14:20"; page shows "O app fica fora do ar durante a restauração"; page shows "voltou para 30/11 09:15"; css=[data-aioson-id="lista-copias"] contains "antes de restaurar"; page shows "o usuário do app é o administrador deste banco"; page shows "Código errado"; page shows "Ela aparece só desta vez"; page shows "q7Vd-Lr2x-9Kp4-Tm8w"; hidden: text=q7Vd-Lr2x-9Kp4-Tm8w; disabled: role=button[name="Trocar senha"]; page shows "Ela fica aqui até você apagar"; css=[data-aioson-id="removidos"] contains "Loja Antiga"; page shows "Nenhuma cópia de app removido"; page shows "Esta VPS roda tudo em contêineres"; css=[data-aioson-id="plataforma"] contains "Banco da plataforma"; page shows "Parado: ainda não tem domínio"; page shows "o dono não tem credencial dele"; css=[data-aioson-id="apps-serv"] contains "Abrir na Bancada"; page shows "Banco do app (contêiner) · PostgreSQL 16"; visible: role=heading[name="Teste CRUD · PostgreSQL 16"]; page shows "127.0.0.1"; page shows "gerenciador de bancos já conectado"; page shows "Só o dono do painel restaura uma cópia"; role=button[name="Restaurar"] = 0

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 452 |
| 1 | wait role=button[name="Pular o tour"] |  | ok | role=button[name="Pular o tour"] is visible | 873 |
| 2 | expect | PROM-01 | ok | "Os bancos dos seus apps" found 1× | 3 |
| 3 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 30 |
| 4 | expect | PROM-10 | ok | "Por onde o banco pode ser alcançado" found 1× | 330 |
| 5 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 35 |
| 6 | expect | PROM-02 | ok | "Consulte e corrija dados" found 1× | 322 |
| 7 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 43 |
| 8 | expect | PROM-03, PROM-04 | ok | "Cópias e credencial" found 1× | 325 |
| 9 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 43 |
| 10 | expect | PROM-08 | ok | "O que roda na VPS" found 1× | 439 |
| 11 | click role=button[name="Começar"] |  | ok | click role=button[name="Começar"] | 40 |
| 12 | expect |  | ok | css=#tour is not visible | 4 |
| 13 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 2 |
| 14 | expect | PROM-01 | ok | role=button[name=/Teste CRUD.*PostgreSQL 16/] is visible | 5 |
| 15 | expect | PROM-01 | ok | role=button[name=/Loja Sabor.*MySQL 8\.4/] is visible | 6 |
| 16 | expect | PROM-10 | ok | "Fechado. Nenhuma porta aberta" found 1× | 3 |
| 17 | click role=button[name="Por quê?"] | PROM-09 | ok | click role=button[name="Por quê?"] | 33 |
| 18 | expect | PROM-09, PROM-11 | ok | "Mexer nele pode tirar o painel do ar" found 1× | 2 |
| 19 | click role=button[name="Executar"] | PROM-02 | ok | click role=button[name="Executar"] | 36 |
| 20 | expect css=table.grade | PROM-02 | ok | text of css=table.grade (1): "idtitledonecreated_at1Comprar pãotrue2026-11-30 18:022Ligar para a contadorafalse2026-11-30 18:053Revisar o orçamentofal…" | 24 |
| 21 | fill label=Consulta SQL |  | ok | filled label=Consulta SQL with "DELETE FROM tasks WHERE id = 5;" | 9 |
| 22 | click role=button[name="Executar"] |  | ok | click role=button[name="Executar"] | 49 |
| 23 | expect | PROM-02 | ok | "Este banco está em somente leitura" found 1× | 2 |
| 24 | click role=button[name="Liberar escrita"] >>first |  | ok | click role=button[name="Liberar escrita"] >>first | 44 |
| 25 | fill label=/Digite o nome do banco/ |  | ok | filled label=/Digite o nome do banco/ with "teste_crud" | 6 |
| 26 | fill label=Sua senha do painel |  | ok | filled label=Sua senha do painel with (masked) | 12 |
| 27 | click role=button[name="Liberar por 10 minutos"] | PROM-02 | ok | click role=button[name="Liberar por 10 minutos"] | 52 |
| 28 | expect | PROM-02 | ok | "Escrita liberada por você" found 1× | 2 |
| 29 | fill label=Consulta SQL |  | ok | filled label=Consulta SQL with "SELECT * FROM tasks;" | 10 |
| 30 | click role=button[name="Executar"] |  | ok | click role=button[name="Executar"] | 37 |
| 31 | dblclick role=cell[name=/title da linha 5/] |  | ok | dblclick role=cell[name=/title da linha 5/] | 50 |
| 32 | fill label=Novo valor |  | ok | filled label=Novo valor with "Pagar o aluguel" | 4 |
| 33 | press label=Novo valor |  | ok | pressed Enter on label=Novo valor | 9 |
| 34 | expect | PROM-02 | ok | "1 alteração ainda não aplicada" found 1× | 117 |
| 35 | click role=button[name="Aplicar"] | PROM-02 | ok | click role=button[name="Aplicar"] | 51 |
| 36 | expect css=table.grade | PROM-02 | ok | text of css=table.grade (1): "idtitledonecreated_at1Comprar pãotrue2026-11-30 18:022Ligar para a contadorafalse2026-11-30 18:053Revisar o orçamentofal…" | 3 |
| 37 | click role=button[name="Voltar a somente leitura"] |  | ok | click role=button[name="Voltar a somente leitura"] | 45 |
| 38 | expect | PROM-02 | ok | "Somente leitura. Para corrigir um dado" found 1× | 2 |
| 39 | click role=tab[name="Cópias"] | PROM-03 | ok | click role=tab[name="Cópias"] | 31 |
| 40 | expect | PROM-03 | ok | "cópias guardadas por 7 dias" found 1× | 2 |
| 41 | click role=button[name="Fazer cópia agora"] | PROM-03 | ok | click role=button[name="Fazer cópia agora"] | 34 |
| 42 | expect | PROM-03 | ok | "Copiando o banco" found 1× | 2 |
| 43 | wait |  | ok | "01/12 14:20" appeared | 1846 |
| 44 | expect css=[data-aioson-id="lista-copias"] | PROM-03 | ok | text of css=[data-aioson-id="lista-copias"] (1): "01/12 14:20feita por você2,1 MBBaixarRestaurar01/12 14:02feita por você2,1 MBBaixarRestaurar30/11 09:15antes de uma atua…" | 2 |
| 45 | click role=button[name="Restaurar"] >>last | PROM-03 | ok | click role=button[name="Restaurar"] >>last | 2444 |
| 46 | expect | PROM-03 | ok | "O app fica fora do ar durante a restauração" found 1× | 5 |
| 47 | fill label=/Digite o nome do banco/ |  | ok | filled label=/Digite o nome do banco/ with "teste_crud" | 5 |
| 48 | fill label=Código do seu app autenticador |  | ok | filled label=Código do seu app autenticador with "123456" | 9 |
| 49 | click css=.modal button.btn-perigo | PROM-03 | ok | click css=.modal button.btn-perigo | 32 |
| 50 | wait |  | ok | "Restauração concluída" appeared | 3893 |
| 51 | expect | PROM-03 | ok | "voltou para 30/11 09:15" found 1× | 2 |
| 52 | click role=button[name="Fechar"] |  | ok | click role=button[name="Fechar"] | 35 |
| 53 | expect css=[data-aioson-id="lista-copias"] | PROM-03 | ok | text of css=[data-aioson-id="lista-copias"] (1): "01/12 14:30antes de restaurar2,1 MBBaixarRestaurar01/12 14:20feita por você2,1 MBBaixarRestaurar01/12 14:02feita por voc…" | 4 |
| 54 | click role=tab[name="Credencial"] | PROM-04 | ok | click role=tab[name="Credencial"] | 33 |
| 55 | expect | PROM-04, PROM-11 | ok | "o usuário do app é o administrador deste banco" found 1× | 2 |
| 56 | click role=button[name="Mostrar credencial do app"] | PROM-04 | ok | click role=button[name="Mostrar credencial do app"] | 46 |
| 57 | fill label=Código do seu app autenticador |  | ok | filled label=Código do seu app autenticador with "000000" | 8 |
| 58 | click role=button[name="Mostrar"][exact] |  | ok | click role=button[name="Mostrar"][exact] | 41 |
| 59 | expect | PROM-04 | ok | "Código errado" found 1× | 2 |
| 60 | fill label=Código do seu app autenticador |  | ok | filled label=Código do seu app autenticador with "123456" | 6 |
| 61 | click role=button[name="Mostrar"][exact] | PROM-04 | ok | click role=button[name="Mostrar"][exact] | 43 |
| 62 | expect | PROM-04, PROM-12 | ok | "Ela aparece só desta vez" found 1× | 2 |
| 63 | click role=button[name="Revelar"] |  | ok | click role=button[name="Revelar"] | 48 |
| 64 | expect | PROM-04 | ok | "q7Vd-Lr2x-9Kp4-Tm8w" found 1× | 2 |
| 65 | click role=button[name="Fechar"] |  | ok | click role=button[name="Fechar"] | 46 |
| 66 | expect | PROM-12 | ok | text=q7Vd-Lr2x-9Kp4-Tm8w is not visible | 1 |
| 67 | click role=button[name=/Loja Sabor/] |  | ok | click role=button[name=/Loja Sabor/] | 33 |
| 68 | click role=tab[name="Credencial"] |  | ok | click role=tab[name="Credencial"] | 34 |
| 69 | expect | PROM-11 | ok | role=button[name="Trocar senha"] is disabled | 4 |
| 70 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 3 |
| 71 | expect | PROM-03 | ok | "Ela fica aqui até você apagar" found 1× | 2 |
| 72 | expect css=[data-aioson-id="removidos"] | PROM-03 | ok | text of css=[data-aioson-id="removidos"] (1): "Loja AntigaPostgreSQL 16removido em 27/11 16:403,4 MBBaixarApagar" | 8 |
| 73 | click role=button[name="Apagar"] | PROM-03 | ok | click role=button[name="Apagar"] | 34 |
| 74 | fill label=/Digite o nome do app/ |  | ok | filled label=/Digite o nome do app/ with "Loja Antiga" | 7 |
| 75 | click role=button[name="Apagar cópia"] |  | ok | click role=button[name="Apagar cópia"] | 42 |
| 76 | expect | PROM-03 | ok | "Nenhuma cópia de app removido" found 1× | 2 |
| 77 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 2 |
| 78 | expect | PROM-08 | ok | "Esta VPS roda tudo em contêineres" found 1× | 5 |
| 79 | expect css=[data-aioson-id="plataforma"] | PROM-08 | ok | text of css=[data-aioson-id="plataforma"] (1): "Plataformamantém o painel no ar · não é dos seus appsServiçoEstadoMemóriaOnde e por quêProxy (Caddy)no ar38 MBRecebe as …" | 4 |
| 80 | expect | PROM-08 | ok | "Parado: ainda não tem domínio" found 1× | 3 |
| 81 | click role=button[name="Por que não aparece na Bancada?"] | PROM-09 | ok | click role=button[name="Por que não aparece na Bancada?"] | 34 |
| 82 | expect | PROM-09 | ok | "o dono não tem credencial dele" found 1× | 2 |
| 83 | expect css=[data-aioson-id="apps-serv"] | PROM-08 | ok | text of css=[data-aioson-id="apps-serv"] (1): "Appscada app com o contêiner dele, o banco e o RedisParteEstadoMemóriaDetalheTeste CRUDno ar70 MBteste.aioson.combancono…" | 7 |
| 84 | click role=button[name="Ligar"] | PROM-08 | ok | click role=button[name="Ligar"] | 41 |
| 85 | wait |  | ok | "Login dos apps que pedem conta" appeared | 1345 |
| 86 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 1 |
| 87 | expect | PROM-01 | ok | "Banco do app (contêiner) · PostgreSQL 16" found 1× | 3 |
| 88 | click role=link[name="Abrir na Bancada"] | PROM-01 | ok | click role=link[name="Abrir na Bancada"] | 33 |
| 89 | expect | PROM-01 | ok | role=heading[name="Teste CRUD · PostgreSQL 16"] is visible | 114 |
| 90 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 2 |
| 91 | click role=button[name="Usar em outro programa"] >>first | PROM-05, PROM-06 | ok | click role=button[name="Usar em outro programa"] >>first | 33 |
| 92 | wait |  | ok | "Vale enquanto o Play estiver aberto" appeared | 1339 |
| 93 | expect | PROM-06 | ok | "127.0.0.1" found 1× | 1 |
| 94 | click role=button[name="Fechar"] |  | ok | click role=button[name="Fechar"] | 25 |
| 95 | click role=button[name="Abrir no Bancos"] >>first | PROM-05 | ok | click role=button[name="Abrir no Bancos"] >>first | 32 |
| 96 | expect | PROM-05 | ok | "gerenciador de bancos já conectado" found 1× | 2 |
| 97 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/vps-app-databases/prototype.html | 2 |
| 98 | click role=button[name="Dono"] |  | ok | click role=button[name="Dono"] | 30 |
| 99 | click role=menuitem[name="Ver como co-administrador"] | PROM-03 | ok | click role=menuitem[name="Ver como co-administrador"] | 37 |
| 100 | expect | PROM-03 | ok | "Só o dono do painel restaura uma cópia" found 1× | 2 |
| 101 | expect role=button[name="Restaurar"] | PROM-03 | ok | role=button[name="Restaurar"] count = 0 | 2 |

