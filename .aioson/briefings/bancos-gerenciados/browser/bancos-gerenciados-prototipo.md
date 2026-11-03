# Browser walkthrough — bancos-gerenciados-prototipo

- Verdict: **PASS** (144/144 steps executed ok)
- Target: file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html (file, scope prototype)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/briefings/bancos-gerenciados/walkthrough-prototipo.json (sha256 7b0594a54a03)
- Replay: `aioson browser:run . --script=.aioson/briefings/bancos-gerenciados/walkthrough-prototipo.json --file=.aioson/briefings/bancos-gerenciados/prototype.html --slug=bancos-gerenciados --prototype`
- Artifacts: the folder holds this run only (8 file(s), 1070 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| PROM-05 | PASS | 2, 4, 10, 37, 38, 40, 41, 43, 44, 45, 49, 51, 52, 54, 55, 59, 60, 63, 65, 66, 69, 70, 71, 72, 75, 76, 77, 79, 81, 82, 83, 84, 86, 89, 91, 92, 94, 95, 96, 99, 102, 103, 107, 109, 111, 112, 113, 124, 125, 127 |  |
| PROM-04 | PASS | 6, 26, 28, 29, 30, 31, 33, 34, 135, 138, 139, 141 |  |
| PROM-06 | PASS | 8, 13, 14, 15, 16, 20, 21, 23, 115, 118, 120, 121, 122 |  |
| PROM-01 | PASS | 13, 15, 16, 23, 29, 138, 139, 140, 141 |  |
| PROM-03 | PASS | 17, 24, 94 |  |
| PROM-02 | PASS | 27 |  |

## Production-path smoke (derived)

- Entry: file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html
- Trigger: click role=button[name="Próximo"]
- Real boundary: (no boundary step proven)
- State change: "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" found 1×; role=button[name="Continuar"] is disabled; "PROJECT_QUEUE_REDIS_URL" found 1×; "novo, no PostgreSQL deste Play" found 1×; "agenda_clinica" found 1×; "agenda-clinica:*" found 1×; "Redis fila em 91% do teto" found 1×; "O servidor do Play é MariaDB e atende os apps MySQL" found 1×; "postgresql-16 16.4" found 1×; "Ainda há apps usando PostgreSQL" found 1×; "O painel não para nem desinstala este servidor" found 1×; css=[data-aioson-primary] is visible; "Protegido · só leitura" found 1×; "O nome não confere. Digite aioson_app_crm." found 1×; "(11) 91234-5678" found 1×; "1 alteração pendente" found 1×; "contatos.csv baixado" found 1×; "Consulta "Contato 3" salva." found 1×; "Protegido · só leitura" found 1×; "Confirme sua senha para abrir a visão do servidor" found 1×; "é o banco do app CRM" found 1×; "Use só minúsculas, números e _, começando com letra." found 1×; "Banco relatorios_bi criado." found 1×; "Cada app só enxerga o próprio prefixo" found 1×; "recepcao" found 1×; "(recusado) CONFIG não roda pela bancada." found 1×; "(integer) 1742" found 1×; "O valor fica guardado por 10 s para desfazer." found 1×; "Chave devolvida." found 1×; "Esta instância é hospedada e ainda não instala PostgreSQL" found 1×; "Use o formato postgresql://usuário:senha@host:porta/banco." found 1×; role=button[name="Continuar"] is enabled; "Banco do app" found 1×; css=.arv-db[aria-current="true"] is visible; css=[data-state="loading"]>>first is visible; "Nenhum banco para abrir ainda" found 1×; "O servidor do Play não respondeu" found 1×; "1 app sem banco: Agenda Clínica" found 1×; eval → light
- Visible result: page shows "A bancada abre protegida"; page shows "Só os bancos que o Play conhece"; page shows "Servidores que o Play instala"; page shows "O assistente instala o que falta"; page shows "Do app para a bancada"; page shows "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play"; disabled: role=button[name="Continuar"]; page shows "PROJECT_QUEUE_REDIS_URL"; page shows "novo, no PostgreSQL deste Play"; page shows "agenda_clinica"; page shows "agenda-clinica:*"; page shows "Redis fila em 91% do teto"; page shows "O servidor do Play é MariaDB e atende os apps MySQL"; page shows "postgresql-16 16.4"; page shows "Ainda há apps usando PostgreSQL"; page shows "O painel não para nem desinstala este servidor"; visible: css=[data-aioson-primary]; page shows "Protegido · só leitura"; page shows "O nome não confere. Digite aioson_app_crm."; page shows "(11) 91234-5678"; page shows "1 alteração pendente"; page shows "contatos.csv baixado"; page shows "Consulta "Contato 3" salva."; page shows "Protegido · só leitura"; page shows "Confirme sua senha para abrir a visão do servidor"; page shows "é o banco do app CRM"; page shows "Use só minúsculas, números e _, começando com letra."; page shows "Banco relatorios_bi criado."; page shows "Cada app só enxerga o próprio prefixo"; page shows "recepcao"; page shows "(recusado) CONFIG não roda pela bancada."; page shows "(integer) 1742"; page shows "O valor fica guardado por 10 s para desfazer."; page shows "Chave devolvida."; page shows "Esta instância é hospedada e ainda não instala PostgreSQL"; page shows "Use o formato postgresql://usuário:senha@host:porta/banco."; enabled: role=button[name="Continuar"]; page shows "Banco do app"; visible: css=.arv-db[aria-current="true"]; visible: css=[data-state="loading"]>>first; page shows "Nenhum banco para abrir ainda"; page shows "O servidor do Play não respondeu"; page shows "1 app sem banco: Agenda Clínica"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 365 |
| 1 | wait role=button[name="Pular o tour"] |  | ok | role=button[name="Pular o tour"] is visible | 868 |
| 2 | expect | PROM-05 | ok | "A bancada abre protegida" found 1× | 3 |
| 3 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 25 |
| 4 | expect | PROM-05 | ok | "Só os bancos que o Play conhece" found 1× | 325 |
| 5 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 24 |
| 6 | expect | PROM-04 | ok | "Servidores que o Play instala" found 1× | 447 |
| 7 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 37 |
| 8 | expect | PROM-06 | ok | "O assistente instala o que falta" found 1× | 446 |
| 9 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 18 |
| 10 | expect | PROM-05 | ok | "Do app para a bancada" found 1× | 434 |
| 11 | click role=button[name="Concluir"] |  | ok | click role=button[name="Concluir"] | 16 |
| 12 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 13 | expect | PROM-06, PROM-01 | ok | "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" found 1× | 2 |
| 14 | expect | PROM-06 | ok | role=button[name="Continuar"] is disabled | 8 |
| 15 | click role=button[name="Instalar PostgreSQL e continuar"] | PROM-06, PROM-01 | ok | click role=button[name="Instalar PostgreSQL e continuar"] | 41 |
| 16 | wait | PROM-06, PROM-01 | ok | "Um banco novo será criado no PostgreSQL deste Play" appeared | 6443 |
| 17 | expect | PROM-03 | ok | "PROJECT_QUEUE_REDIS_URL" found 1× | 2 |
| 18 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 37 |
| 19 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 33 |
| 20 | expect | PROM-06 | ok | "novo, no PostgreSQL deste Play" found 1× | 1 |
| 21 | click role=button[name="Instalar app"] | PROM-06 | ok | click role=button[name="Instalar app"] | 32 |
| 22 | wait |  | ok | url is file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 1644 |
| 23 | expect | PROM-06, PROM-01 | ok | "agenda_clinica" found 1× | 2 |
| 24 | expect | PROM-03 | ok | "agenda-clinica:*" found 1× | 1 |
| 25 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 26 | expect | PROM-04 | ok | "Redis fila em 91% do teto" found 1× | 1 |
| 27 | expect | PROM-02 | ok | "O servidor do Play é MariaDB e atende os apps MySQL" found 1× | 2 |
| 28 | click role=button[name="Detalhes"][exact]>>nth=1 | PROM-04 | ok | click role=button[name="Detalhes"][exact]>>nth=1 | 32 |
| 29 | expect | PROM-04, PROM-01 | ok | "postgresql-16 16.4" found 1× | 2 |
| 30 | click role=button[name="Desinstalar"] | PROM-04 | ok | click role=button[name="Desinstalar"] | 364 |
| 31 | expect | PROM-04 | ok | "Ainda há apps usando PostgreSQL" found 1× | 2 |
| 32 | click role=button[name="Fechar"]>>last |  | ok | click role=button[name="Fechar"]>>last | 31 |
| 33 | click role=button[name="Detalhes"][exact]>>first | PROM-04 | ok | click role=button[name="Detalhes"][exact]>>first | 33 |
| 34 | expect | PROM-04 | ok | "O painel não para nem desinstala este servidor" found 1× | 2 |
| 35 | click role=button[name="Fechar"]>>last |  | ok | click role=button[name="Fechar"]>>last | 363 |
| 36 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 37 | expect | PROM-05 | ok | css=[data-aioson-primary] is visible | 6 |
| 38 | expect | PROM-05 | ok | "Protegido · só leitura" found 1× | 2 |
| 39 | fill role=textbox[name=/SQL para/] |  | ok | filled role=textbox[name=/SQL para/] with "UPDATE contatos SET telefone = '(11) 91234-5678' WHERE id = 3" | 11 |
| 40 | click role=button[name="Executar"] | PROM-05 | ok | click role=button[name="Executar"] | 32 |
| 41 | wait | PROM-05 | ok | "UPDATE recusado: o banco está protegido" appeared | 828 |
| 42 | fill role=textbox[name=/SQL para/] |  | ok | filled role=textbox[name=/SQL para/] with "SELECT * FROM aioson_play_online.panel_sessions" | 5 |
| 43 | click role=button[name="Executar"] | PROM-05 | ok | click role=button[name="Executar"] | 32 |
| 44 | wait | PROM-05 | ok | "Banco do sistema" appeared | 809 |
| 45 | click role=button[name="Liberar escrita"]>>first | PROM-05 | ok | click role=button[name="Liberar escrita"]>>first | 27 |
| 46 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_errado" | 5 |
| 47 | fill label=Sua senha do painel |  | ok | filled label=Sua senha do painel with (masked) | 4 |
| 48 | click role=button[name="Liberar por 10 minutos"] |  | ok | click role=button[name="Liberar por 10 minutos"] | 39 |
| 49 | expect | PROM-05 | ok | "O nome não confere. Digite aioson_app_crm." found 1× | 1 |
| 50 | fill label=Digite o nome do banco para confirmar |  | ok | filled label=Digite o nome do banco para confirmar with "aioson_app_crm" | 4 |
| 51 | click role=button[name="Liberar por 10 minutos"] | PROM-05 | ok | click role=button[name="Liberar por 10 minutos"] | 33 |
| 52 | wait | PROM-05 | ok | "Escrita liberada" appeared | 2 |
| 53 | fill role=textbox[name=/SQL para/] |  | ok | filled role=textbox[name=/SQL para/] with "UPDATE contatos SET telefone = '(11) 91234-5678' WHERE id = 3" | 6 |
| 54 | click role=button[name="Executar"] | PROM-05 | ok | click role=button[name="Executar"] | 37 |
| 55 | wait | PROM-05 | ok | "1 linha alterada em contatos." appeared | 308 |
| 56 | fill role=textbox[name=/SQL para/] |  | ok | filled role=textbox[name=/SQL para/] with "SELECT id, nome, telefone FROM contatos WHERE id = 3" | 4 |
| 57 | click role=button[name="Executar"] |  | ok | click role=button[name="Executar"] | 37 |
| 58 | wait css=td[data-c="nome"] |  | ok | css=td[data-c="nome"] is visible | 319 |
| 59 | expect | PROM-05 | ok | "(11) 91234-5678" found 1× | 2 |
| 60 | dblclick css=td[data-c="nome"] | PROM-05 | ok | dblclick css=td[data-c="nome"] | 30 |
| 61 | fill css=.cel-in |  | ok | filled css=.cel-in with "Carla Mendes Souza" | 4 |
| 62 | press css=.cel-in |  | ok | pressed Enter on css=.cel-in | 6 |
| 63 | expect | PROM-05 | ok | "1 alteração pendente" found 1× | 3 |
| 64 | click role=button[name="Aplicar alterações"] |  | ok | click role=button[name="Aplicar alterações"] | 37 |
| 65 | click role=button[name="Aplicar alterações"]>>last | PROM-05 | ok | click role=button[name="Aplicar alterações"]>>last | 34 |
| 66 | wait | PROM-05 | ok | "1 linha atualizada em contatos" appeared | 2 |
| 67 | fill role=textbox[name=/SQL para/] |  | ok | filled role=textbox[name=/SQL para/] with "SELECT nome FROM contatos WHERE id = 3" | 5 |
| 68 | click role=button[name="Executar"] |  | ok | click role=button[name="Executar"] | 41 |
| 69 | wait | PROM-05 | ok | "Carla Mendes Souza" appeared | 830 |
| 70 | click role=button[name="Exportar CSV"] | PROM-05 | ok | click role=button[name="Exportar CSV"] | 39 |
| 71 | expect | PROM-05 | ok | "contatos.csv baixado" found 1× | 2 |
| 72 | click role=button[name="Salvar consulta"] | PROM-05 | ok | click role=button[name="Salvar consulta"] | 30 |
| 73 | fill label=Nome |  | ok | filled label=Nome with "Contato 3" | 5 |
| 74 | click role=button[name="Salvar"][exact] |  | ok | click role=button[name="Salvar"][exact] | 33 |
| 75 | expect | PROM-05 | ok | "Consulta "Contato 3" salva." found 1× | 2 |
| 76 | click role=button[name="Voltar ao protegido"] | PROM-05 | ok | click role=button[name="Voltar ao protegido"] | 46 |
| 77 | expect | PROM-05 | ok | "Protegido · só leitura" found 1× | 2 |
| 78 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 1 |
| 79 | expect | PROM-05 | ok | "Confirme sua senha para abrir a visão do servidor" found 1× | 4 |
| 80 | fill label=Senha da conta |  | ok | filled label=Senha da conta with (masked) | 10 |
| 81 | click role=button[name="Confirmar e abrir"] | PROM-05 | ok | click role=button[name="Confirmar e abrir"] | 31 |
| 82 | wait | PROM-05 | ok | "relatorios_tmp" appeared | 29 |
| 83 | click role=button[name="Apagar"]>>first | PROM-05 | ok | click role=button[name="Apagar"]>>first | 37 |
| 84 | expect | PROM-05 | ok | "é o banco do app CRM" found 1× | 1 |
| 85 | click role=button[name="Fechar"]>>last |  | ok | click role=button[name="Fechar"]>>last | 30 |
| 86 | click role=button[name="Criar banco"] | PROM-05 | ok | click role=button[name="Criar banco"] | 36 |
| 87 | fill label=Nome do banco |  | ok | filled label=Nome do banco with "Relatorios-BI" | 4 |
| 88 | click role=button[name="Criar banco"]>>last |  | ok | click role=button[name="Criar banco"]>>last | 28 |
| 89 | expect | PROM-05 | ok | "Use só minúsculas, números e _, começando com letra." found 1× | 2 |
| 90 | fill label=Nome do banco |  | ok | filled label=Nome do banco with "relatorios_bi" | 4 |
| 91 | click role=button[name="Criar banco"]>>last | PROM-05 | ok | click role=button[name="Criar banco"]>>last | 31 |
| 92 | expect | PROM-05 | ok | "Banco relatorios_bi criado." found 1× | 1 |
| 93 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 1 |
| 94 | expect | PROM-03, PROM-05 | ok | "Cada app só enxerga o próprio prefixo" found 1× | 18 |
| 95 | click role=button[name=/sessao:8f2c1a/] | PROM-05 | ok | click role=button[name=/sessao:8f2c1a/] | 30 |
| 96 | expect | PROM-05 | ok | "recepcao" found 1× | 1 |
| 97 | fill label=Comando Redis |  | ok | filled label=Comando Redis with "CONFIG GET maxmemory" | 4 |
| 98 | press label=Comando Redis |  | ok | pressed Enter on label=Comando Redis | 7 |
| 99 | expect | PROM-05 | ok | "(recusado) CONFIG não roda pela bancada." found 1× | 2 |
| 100 | fill label=Comando Redis |  | ok | filled label=Comando Redis with "TTL sessao:8f2c1a" | 4 |
| 101 | press label=Comando Redis |  | ok | pressed Enter on label=Comando Redis | 4 |
| 102 | expect | PROM-05 | ok | "(integer) 1742" found 1× | 1 |
| 103 | click role=button[name="Liberar escrita"] | PROM-05 | ok | click role=button[name="Liberar escrita"] | 41 |
| 104 | fill label=Digite o prefixo para confirmar |  | ok | filled label=Digite o prefixo para confirmar with "atendimento:" | 4 |
| 105 | fill label=Sua senha do painel |  | ok | filled label=Sua senha do painel with (masked) | 3 |
| 106 | click role=button[name="Liberar por 10 minutos"] |  | ok | click role=button[name="Liberar por 10 minutos"] | 29 |
| 107 | wait | PROM-05 | ok | "Escrita liberada" appeared | 2 |
| 108 | click role=button[name=/sessao:8f2c1a/] |  | ok | click role=button[name=/sessao:8f2c1a/] | 27 |
| 109 | click role=button[name="Apagar chave"] | PROM-05 | ok | click role=button[name="Apagar chave"] | 34 |
| 110 | click role=button[name="Apagar chave"]>>last |  | ok | click role=button[name="Apagar chave"]>>last | 34 |
| 111 | expect | PROM-05 | ok | "O valor fica guardado por 10 s para desfazer." found 1× | 2 |
| 112 | click role=button[name="Desfazer"] | PROM-05 | ok | click role=button[name="Desfazer"] | 379 |
| 113 | expect | PROM-05 | ok | "Chave devolvida." found 1× | 2 |
| 114 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 115 | expect | PROM-06 | ok | "Esta instância é hospedada e ainda não instala PostgreSQL" found 1× | 4 |
| 116 | fill label=URL do banco PostgreSQL |  | ok | filled label=URL do banco PostgreSQL with "postgres://sem-senha" | 4 |
| 117 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 39 |
| 118 | expect | PROM-06 | ok | "Use o formato postgresql://usuário:senha@host:porta/banco." found 1× | 1 |
| 119 | fill label=URL do banco PostgreSQL |  | ok | filled label=URL do banco PostgreSQL with (masked) | 4 |
| 120 | click role=button[name="Testar conexão"] | PROM-06 | ok | click role=button[name="Testar conexão"] | 32 |
| 121 | wait | PROM-06 | ok | "conectado: PostgreSQL 16.2 em db.exemplo.com" appeared | 1338 |
| 122 | expect | PROM-06 | ok | role=button[name="Continuar"] is enabled | 2 |
| 123 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 124 | expect | PROM-05 | ok | "Banco do app" found 1× | 6 |
| 125 | click role=link[name="Abrir na bancada"] | PROM-05 | ok | click role=link[name="Abrir na bancada"] | 32 |
| 126 | wait |  | ok | url is file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 0 |
| 127 | expect | PROM-05 | ok | css=.arv-db[aria-current="true"] is visible | 111 |
| 128 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 1 |
| 129 | expect |  | ok | css=[data-state="loading"]>>first is visible | 4 |
| 130 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 131 | expect |  | ok | "Nenhum banco para abrir ainda" found 1× | 3 |
| 132 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 1 |
| 133 | expect |  | ok | "O servidor do Play não respondeu" found 1× | 5 |
| 134 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 135 | expect | PROM-04 | ok | "1 app sem banco: Agenda Clínica" found 1× | 6 |
| 136 | reload |  | ok | reloaded | 65 |
| 137 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/bancos-gerenciados/prototype.html | 2 |
| 138 | click role=button[name="Instalar"][exact] | PROM-01, PROM-04 | ok | click role=button[name="Instalar"][exact] | 50 |
| 139 | click role=button[name="Instalar PostgreSQL"] | PROM-01, PROM-04 | ok | click role=button[name="Instalar PostgreSQL"] | 34 |
| 140 | wait | PROM-01 | ok | "Aguardando o apt" appeared | 821 |
| 141 | wait | PROM-01, PROM-04 | ok | "PostgreSQL 16.4 instalado e no ar" appeared | 5430 |
| 142 | click role=button[name="Trocar para porcelana"] |  | ok | click role=button[name="Trocar para porcelana"] | 29 |
| 143 | eval |  | ok | eval → light | 2 |

