# Browser walkthrough — play-vivo-prototipo

- Verdict: **PASS** (84/84 steps executed ok)
- Target: file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html (file, scope prototype)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/briefings/play-vivo/walkthrough-prototipo.json (sha256 2adf713607cf)
- Replay: `aioson browser:run . --script=.aioson/briefings/play-vivo/walkthrough-prototipo.json --file=.aioson/briefings/play-vivo/prototype.html --slug=play-vivo --prototype`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| PROM-07 | PASS | 2, 12, 31, 33, 34, 35, 36 |  |
| PROM-04 | PASS | 4, 13, 14, 15, 16, 17, 18, 37, 38, 39, 40, 41, 42, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56 |  |
| PROM-03 | PASS | 6, 10, 67, 68, 69, 70, 71 |  |
| PROM-02 | PASS | 8, 78, 80, 81 |  |
| PROM-05 | PASS | 58, 59, 60, 61, 62, 63, 64, 68, 69, 73, 74, 75 |  |
| PROM-11 | PASS | 66, 67 |  |

## Production-path smoke (derived)

- Entry: file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html
- Trigger: click role=button[name="Próximo"]
- Real boundary: (no boundary step proven)
- State change: eval → #/execucoes?state=loading; eval → #/execucoes?state=empty; eval → #/execucoes?state=error; eval → #/execucoes?state=denied; eval → #/sistema; eval → #/sistema?state=parado; eval → #/apps/atendimento/agendas; eval → #/apps/atendimento/filas; eval → #/celular; eval → #/apps/atendimento/workers; eval → #/apps/flow-deck/agendas; eval → #/apps/atendimento/agendas; eval → light
- Visible result: page shows "O relógio do Play"; page shows "Tudo que rodou fica registrado"; page shows "O que precisa de você"; page shows "O app pede, o Play executa"; page shows "No seu celular"; visible: css=[data-aioson-primary]; page shows "de 3 execuções"; page shows "Tentativas desta cadeia"; page shows "Retentativa na fila. Ela aparece no topo da lista."; visible: css=[data-state="loading"]; page shows "Nenhuma execução ainda"; page shows "Não foi possível ler o histórico"; page shows "Só a conta dona vê as execuções"; visible: css=.mp-grande.vivo; page shows "Parado há 7 min"; page shows "sudo aioson-play heartbeat --repair"; page shows "O marca-passo voltou às 14:38."; page shows "Pausar retentativa de certificado?"; hidden: role=dialog; page shows "Retentativa de certificado está pausada."; page shows "Quando uma batida falta"; page shows "Ajustes de processar-fila salvos."; page shows "Use um número de 1 a 50."; page shows "Limites salvos."; page shows "Esvaziar mensagens-whatsapp?"; page shows "Fila mensagens-whatsapp esvaziada."; page shows "Item descartado."; page shows "Como chega: Telegram"; page shows "whatsapp-qr está rodando"; page shows "as últimas 12"; visible: role=button[name="Reiniciar"]; page shows "crash-loop, worker parado"; page shows "Flow Deck não declarou agendas"; css=details pre contains "queues"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/play-vivo/prototype.html | 445 |
| 1 | wait role=button[name="Pular o tour"] |  | ok | role=button[name="Pular o tour"] is visible | 874 |
| 2 | expect | PROM-07 | ok | "O relógio do Play" found 1× | 5 |
| 3 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 47 |
| 4 | expect | PROM-04 | ok | "Tudo que rodou fica registrado" found 1× | 341 |
| 5 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 40 |
| 6 | expect | PROM-03 | ok | "O que precisa de você" found 1× | 336 |
| 7 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 31 |
| 8 | expect | PROM-02 | ok | "O app pede, o Play executa" found 1× | 329 |
| 9 | click role=button[name="Próximo"] |  | ok | click role=button[name="Próximo"] | 38 |
| 10 | expect | PROM-03 | ok | "No seu celular" found 1× | 340 |
| 11 | click role=button[name="Concluir"] |  | ok | click role=button[name="Concluir"] | 43 |
| 12 | expect | PROM-07 | ok | css=[data-aioson-primary] is visible | 4 |
| 13 | select label=Estado | PROM-04 | ok | selected "falhou" in label=Estado | 7 |
| 14 | expect | PROM-04 | ok | "de 3 execuções" found 1× | 5 |
| 15 | click role=button[name=/processar-outbox/]>>first | PROM-04 | ok | click role=button[name=/processar-outbox/]>>first | 38 |
| 16 | expect | PROM-04 | ok | "Tentativas desta cadeia" found 1× | 3 |
| 17 | click role=button[name="Retentar agora"] | PROM-04 | ok | click role=button[name="Retentar agora"] | 420 |
| 18 | expect | PROM-04 | ok | "Retentativa na fila. Ela aparece no topo da lista." found 1× | 6 |
| 19 | select label=Estado |  | ok | selected "todos" in label=Estado | 11 |
| 20 | eval |  | ok | eval → #/execucoes?state=loading | 10 |
| 21 | expect |  | ok | css=[data-state="loading"] is visible | 8 |
| 22 | eval |  | ok | eval → #/execucoes?state=empty | 3 |
| 23 | expect |  | ok | "Nenhuma execução ainda" found 1× | 5 |
| 24 | eval |  | ok | eval → #/execucoes?state=error | 8 |
| 25 | expect |  | ok | "Não foi possível ler o histórico" found 1× | 8 |
| 26 | click role=button[name="Tentar de novo"] |  | ok | click role=button[name="Tentar de novo"] | 52 |
| 27 | wait css=[data-aioson-tour="lista"] |  | ok | css=[data-aioson-tour="lista"] is visible | 1316 |
| 28 | eval |  | ok | eval → #/execucoes?state=denied | 2 |
| 29 | expect |  | ok | "Só a conta dona vê as execuções" found 1× | 6 |
| 30 | eval |  | ok | eval → #/sistema | 2 |
| 31 | expect | PROM-07 | ok | css=.mp-grande.vivo is visible | 14 |
| 32 | eval |  | ok | eval → #/sistema?state=parado | 4 |
| 33 | expect | PROM-07 | ok | "Parado há 7 min" found 1× | 4 |
| 34 | expect | PROM-07 | ok | "sudo aioson-play heartbeat --repair" found 1× | 10 |
| 35 | click role=link[name="Já rodei o comando"] | PROM-07 | ok | click role=link[name="Já rodei o comando"] | 37 |
| 36 | expect | PROM-07 | ok | "O marca-passo voltou às 14:38." found 1× | 109 |
| 37 | click role=button[name="Pausar"]>>first | PROM-04 | ok | click role=button[name="Pausar"]>>first | 41 |
| 38 | expect | PROM-04 | ok | "Pausar retentativa de certificado?" found 1× | 2 |
| 39 | click role=button[name="Cancelar"] | PROM-04 | ok | click role=button[name="Cancelar"] | 30 |
| 40 | expect | PROM-04 | ok | role=dialog is not visible | 1 |
| 41 | click role=button[name="Pausar"]>>first | PROM-04 | ok | click role=button[name="Pausar"]>>first | 32 |
| 42 | click role=button[name="Pausar tarefa"] | PROM-04 | ok | click role=button[name="Pausar tarefa"] | 40 |
| 43 | expect | PROM-04 | ok | "Retentativa de certificado está pausada." found 1× | 5 |
| 44 | eval |  | ok | eval → #/apps/atendimento/agendas | 4 |
| 45 | click role=button[name="Ajustar processar-fila"] | PROM-04 | ok | click role=button[name="Ajustar processar-fila"] | 54 |
| 46 | expect | PROM-04 | ok | "Quando uma batida falta" found 1× | 2 |
| 47 | check role=radio[name=/Rodar todas/] | PROM-04 | ok | check role=radio[name=/Rodar todas/] | 395 |
| 48 | click role=button[name="Salvar ajustes"] | PROM-04 | ok | click role=button[name="Salvar ajustes"] | 40 |
| 49 | expect | PROM-04 | ok | "Ajustes de processar-fila salvos." found 1× | 5 |
| 50 | click role=button[name="Limites"] | PROM-04 | ok | click role=button[name="Limites"] | 42 |
| 51 | fill label=Máximo de agendas | PROM-04 | ok | filled label=Máximo de agendas with "0" | 9 |
| 52 | click role=button[name="Salvar limites"] | PROM-04 | ok | click role=button[name="Salvar limites"] | 390 |
| 53 | expect | PROM-04 | ok | "Use um número de 1 a 50." found 1× | 2 |
| 54 | fill label=Máximo de agendas | PROM-04 | ok | filled label=Máximo de agendas with "12" | 6 |
| 55 | click role=button[name="Salvar limites"] | PROM-04 | ok | click role=button[name="Salvar limites"] | 41 |
| 56 | expect | PROM-04 | ok | "Limites salvos." found 1× | 3 |
| 57 | eval |  | ok | eval → #/apps/atendimento/filas | 1 |
| 58 | click role=button[name="Esvaziar"]>>first | PROM-05 | ok | click role=button[name="Esvaziar"]>>first | 51 |
| 59 | expect | PROM-05 | ok | "Esvaziar mensagens-whatsapp?" found 1× | 2 |
| 60 | click role=button[name="Esvaziar fila"] | PROM-05 | ok | click role=button[name="Esvaziar fila"] | 44 |
| 61 | expect | PROM-05 | ok | "Fila mensagens-whatsapp esvaziada." found 1× | 1 |
| 62 | click role=button[name="Descartar"]>>first | PROM-05 | ok | click role=button[name="Descartar"]>>first | 31 |
| 63 | click role=button[name="Descartar item"] | PROM-05 | ok | click role=button[name="Descartar item"] | 35 |
| 64 | expect | PROM-05 | ok | "Item descartado." found 1× | 2 |
| 65 | eval |  | ok | eval → #/celular | 2 |
| 66 | expect | PROM-11 | ok | "Como chega: Telegram" found 1× | 14 |
| 67 | click role=button[name="Religar"]>>first | PROM-03, PROM-11 | ok | click role=button[name="Religar"]>>first | 30 |
| 68 | click role=button[name="Religar worker"] | PROM-03, PROM-05 | ok | click role=button[name="Religar worker"] | 918 |
| 69 | expect | PROM-03, PROM-05 | ok | "whatsapp-qr está rodando" found 1× | 1 |
| 70 | click role=button[name=/^Execuções$/] | PROM-03 | ok | click role=button[name=/^Execuções$/] | 31 |
| 71 | expect | PROM-03 | ok | "as últimas 12" found 1× | 2 |
| 72 | eval |  | ok | eval → #/apps/atendimento/workers | 1 |
| 73 | expect | PROM-05 | ok | role=button[name="Reiniciar"] is visible | 4 |
| 74 | click role=button[name="Logs"] | PROM-05 | ok | click role=button[name="Logs"] | 44 |
| 75 | expect | PROM-05 | ok | "crash-loop, worker parado" found 1× | 1 |
| 76 | click role=button[name="Fechar"]>>last |  | ok | click role=button[name="Fechar"]>>last | 364 |
| 77 | eval |  | ok | eval → #/apps/flow-deck/agendas | 2 |
| 78 | expect | PROM-02 | ok | "Flow Deck não declarou agendas" found 1× | 2 |
| 79 | eval |  | ok | eval → #/apps/atendimento/agendas | 2 |
| 80 | click text=Como o app declarou | PROM-02 | ok | click text=Como o app declarou | 78 |
| 81 | expect css=details pre | PROM-02 | ok | text of css=details pre (1): "{   "manifest_schema_version": "2.1",   "schedules": [     { "name": "processar-fila", "route": "/api/cron/process-queue…" | 21 |
| 82 | click role=button[name="Trocar para porcelana"] |  | ok | click role=button[name="Trocar para porcelana"] | 49 |
| 83 | eval |  | ok | eval → light | 1 |

