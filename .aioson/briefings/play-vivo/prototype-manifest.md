---
feature: play-vivo
status: approved
identity: .aioson/context/identity.md
surface_mode: operate
design_skill: interface-design
approved_at: 2026-10-01T20:05:23.209Z
---

# Prototype manifest — Play vivo

> Mock only — refresh resets, no backend. O protótipo mostra telas, estados e
> interações das Ondas 1 e 2 mais a tela "Precisa de você" no celular (decisão
> F10 da rodada 1). Ele não prova integração com o core, o PM2 nem o cron.

## Design system decision

- Choice: `reuse`.
- Authorizing words: decisão F10 aceita na rodada 1 de refinamento
  (`refinement-feedback.applied-round1.json`, opção `primeiro-prd-mais-celular`),
  cujo texto diz "usando a identidade Tinta & Ouro existente".
- Scope: identidade de marca do projeto (`.aioson/context/identity.md`,
  `scope: brand`, Design-DNA v1 Tinta & Ouro, pele Aioson). Nenhuma identidade
  nova foi criada e nenhuma referência nova foi pedida: o sistema visual já está
  decidido pelo dono desde 2026-09-03.
- Consolidation: não se aplica (reuso).

## Visual direction

- Register: material, na postura de operação (vem da identidade; numa superfície de operar, o acabamento é precisão e granulação estática, não ornamento)
- Thesis: o relógio do Play é uma pauta; cada minuto é uma batida riscada sobre as cinco linhas, cada execução é uma nota pousada no minuto em que rodou, e toda tela de trabalho de fundo lê essa partitura antes da lista
- Anti-goals: nenhum painel genérico de observabilidade com gráfico de CPU ou rosca de status; nenhuma parede de cartões iguais para agendas, filas ou workers; nenhum alarme vermelho em tela cheia; nenhum azul estrutural nem ouro fora de marca, ação primária e gate
- Composition signature: cada tela de trabalho de fundo abre com a pauta do relógio na largura do conteúdo, e a lista logo abaixo é a leitura dela

Detalhe das decisões acima:

- A evidência é a execução com a saída dela, não a métrica. Agenda é linha com
  estado e ação na mesma linha. Falha é pontual, com a ação ao lado e uma faixa
  lateral de 2 px no tom do estado.
- **Signature move:** a **pauta do relógio**. A pauta (D-02) da identidade vira
  o próprio marca-passo: as cinco linhas de 1 px a cada 8 px, o compasso de 2 px
  em cobre à esquerda, um risco por batida, um vão em cobre onde a batida faltou
  e notas coloridas pelo estado da execução. A batida nova chega com um traço
  curto; sob movimento reduzido ela aparece parada.
- **Acabamento:** granulação estática tokenizada (`--grao`) em toda superfície
  (chão, barra do topo, navegação, cards), degraus tonais tinta → superfície →
  superfície 2, lavagens por papel (`--wash-*`) e profundidade por borda; sombra
  só no modal e no card que levanta no hover, como manda a identidade.
- **Ouro é decisão humana:** o bloco "Precisa de você" usa o ouro porque é o
  gate da identidade; cobre fica com o Play; pátina com o que rodou bem; prata
  com o que está pausado.

## Screen inventory

| Core object | Route | Management surface | States demonstrated |
|---|---|---|---|
| Batida (marca-passo) | `#/sistema` | status, pauta de 60 min, batidas perdidas, comando de reparo | batendo, atrasado, parado |
| Execução | `#/execucoes`, gaveta de detalhe | lista filtrável, detalhe com saída e tentativas, retentar, cancelar | populado, carregando, vazio, erro, sem permissão |
| Tarefa do sistema | `#/sistema` | pausar, retomar, rodar agora | ativa, pausada |
| Agenda declarada pelo app | `#/apps/atendimento/agendas` | rodar agora, pausar, retomar, ajustar fuso e políticas; não se exclui (vem do manifest) | ativa, pausada, app sem agendas |
| Fila do app | `#/apps/atendimento/filas` | pausar consumo, retomar, reprocessar falhas, descartar falha, esvaziar | consumindo, pausada, vazia |
| Worker do app | `#/apps/atendimento/workers` | reiniciar, parar, religar, ver logs | rodando, parado, crash-loop |
| Limites do app | gaveta "Limites" em cada app | editar máximo de agendas, intervalo mínimo, execuções simultâneas | válido, erro de validação |
| Precisa de você (celular) | `#/celular` | retentar, religar, dispensar | itens pendentes, tudo resolvido |

## Core interactions

`rodar-agenda-agora`
`pausar-agenda`
`retomar-agenda`
`ajustar-agenda`
`filtrar-execucoes`
`abrir-detalhe-execucao`
`retentar-execucao`
`cancelar-execucao`
`pausar-tarefa-sistema`
`rodar-tarefa-sistema`
`reparar-marca-passo`
`pausar-fila`
`reprocessar-falhas-fila`
`descartar-falha-fila`
`esvaziar-fila`
`reiniciar-worker`
`parar-worker`
`ver-logs-antes-de-religar`
`editar-limites-app`
`resolver-item-celular`
`trocar-tema`

## Runtime matrix

- entry: `#/execucoes`
- loading: `#/execucoes?state=loading`
- empty: `#/execucoes?state=empty`
- error: `#/execucoes?state=error`
- denied: `#/execucoes?state=denied | state=error`
- success: `#/sistema?state=reparado | state=success`
- app: `#/apps/atendimento/agendas`
- app-sem-agendas: `#/apps/flow-deck/agendas | state=empty`
- celular: `#/celular`

## Refinement budget

- Choice: refine.
- Authorizing words: "Continuar refinando" (resposta do dono à pergunta de
  continuação, 01/out/2026). Antes disso, "pode gravar e seguir pro protótipo"
  autorizou só o protótipo inicial.
- Cycle: 1 de 1 consumido (inspecionar → consertar → verificação final),
  encerrado em 01/out/2026. Outro ciclo precisa de novo pedido explícito.

## Quality evidence

- verdict: pass
- evidence: .aioson/context/features/play-vivo/visual-evidence.json
- craft: 4/4
- runtime: measured
- routes: 9

Medição final de 2026-10-01T19:51:54Z: precisão de operação 100/100 (barra
60), 18 de 18 execuções em celular e desktop, estados loading, empty, error e
success verificados, fonte entregue, 6 de 6 superfícies do navegador tematizadas,
tokens 100%, nenhum espaço fora da grade, nenhum sinal de geração.

Checagens feitas no ciclo de refinamento (01/out/2026):

- **Medição inicial** (`kind=visual --runtime --screenshots`): 7 bloqueios e
  avisos de precisão (texto cortado, pauta abaixo da dobra no Marca-passo
  reparado, tokens 47%, 78 espaços fora da grade, 3 sinais de geração, alvos de
  toque abaixo de 44 px, direção visual ilegível pelo verificador).
- **Passada de polimento única:** CSS reescrito sobre tokens (espaço, tipo,
  medidas, movimento, lavagens); rótulos acima de títulos removidos (migalha só
  na página do app); easing com quique trocado por desaceleração; fontes com
  piso de 11 px; texto que quebra linha em vez de cortar; pauta antes do card de
  estado no Marca-passo; alvos de 44 px no celular; abas que quebram linha.
- **Acabamento material:** granulação estática tokenizada misturada ao tom
  (`background-blend-mode`), máscara que esmaece o passado na pauta, lavagens
  por papel e faixa lateral de 2 px nas linhas em falha. Sombra só no modal e no
  card que levanta no hover.
- **Microinterações da assinatura** (todas param sob movimento reduzido):
  1. `risca`: a batida nova se risca na pauta a cada minuto simulado;
  2. `cai`: "Rodar agora" pousa uma nota no minuto atual da pauta, com
     desaceleração;
  3. a nota cresce sob o cursor e abre o detalhe da execução;
  4. a agenda pausada deixa sua linha da pauta em silêncio, com uma pausa vazada
     no lugar da próxima nota.
- **Walkthrough de primeiro contato** (subagente sem contexto, só a árvore de
  acessibilidade, 6 telas): descreveu o produto como "um painel web para quem
  hospeda os próprios apps numa VPS… o trabalho de fundo: tarefas agendadas,
  filas e workers" e o Marca-passo como "o relógio que dispara as agendas (cron a
  cada minuto)". A descrição bate com as promessas do briefing (PROM-04, PROM-05,
  PROM-07). Achados dele corrigidos no mesmo ciclo: religar o worker sem ver os
  logs (entrou "Ver logs" no item e no celular), jargão de planejamento na tela,
  pauta sem explicação na tela inicial, números da pauta sem filtro na página do
  app, link do bloco Filas incoerente com o total, contagens sem rótulo e a
  política de 6 tentativas mal explicada. O tour não apareceu na árvore dele
  porque abre 400 ms após o carregamento; o walkthrough completo prova o tour.
- **Walkthrough completo do protótipo:** `walkthrough-prototipo.json`,
  **PASS 84/84**, relatório em
  `.aioson/briefings/play-vivo/browser/play-vivo-prototipo.md`. Prova PROM-02,
  PROM-03, PROM-04, PROM-05, PROM-07 e PROM-11: os 5 passos do tour, filtro,
  detalhe e retentativa, estados carregando, vazio, erro com "Tentar de novo" e
  sem permissão, marca-passo parado e reparado, modal com cancelar e com
  confirmar, ajuste de políticas, validação de limites com erro e com sucesso,
  esvaziar fila, descartar falha, religar pelo celular, logs do worker, app sem
  agendas, trecho do manifest e troca de tema.
- **Smoke:** `walkthrough-smoke.json`, **PASS 25/25** no protótipo final.
- **Repetição de paleta entre projetos:** o aviso compara o ouro de tinta com o
  projeto "multipli". A família é a identidade de marca do ecossistema AIOSON
  (Design-DNA v1 Tinta & Ouro), fixada pelo dono por escrito em 2026-09-03 para
  todos os produtos; o compartilhamento é deliberado.
- **Fora do alcance do protótipo:** integração real com core, PM2 e cron; push,
  Telegram e WhatsApp são ilustração da Onda 3.
