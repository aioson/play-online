# Expansion Scout - Play vivo

## Why Scout
- Trigger: superfície rica e repetida. O pedido junta automação, agendas,
  filas, painel de execuções, aprovações e gestão por três públicos diferentes
  (dono, usuário final do app, cliente da hospedagem), e o dono pediu
  explicitamente para mapear tudo e levar o sistema "a outro nível".
- Prior expansion artifacts found: nenhum para `play-vivo`. Não há
  `.aioson/context/features/play-vivo/`. O rascunho `play-online-studio` tocou em
  Telegram e MCP (Fase D, fora do MVP), sem agendas.

## Possibility Map
| Lens | Useful possibilities | Why it matters | Risk |
|---|---|---|---|
| Lifecycle states | Execução com estados explícitos: na fila, rodando, ok, falhou, retentando, pulada, perdida, esperando aprovação, cancelada, estourou o tempo | "Verde" precisa significar "funcionou", não só "rodou"; é a tela central nos produtos de referência | Estados demais confundem o usuário final; ele precisa de uma versão simplificada |
| Repeated-use UX | Linguagem natural → agenda, com prévia das próximas 5 execuções no fuso de quem cria; modelos prontos ("todo dia útil às 8 h", "24 h antes de cada evento") | Quem não é dev não escreve cron | A conversão usa IA e custa resposta do gateway |
| Control and trust | Cotas por camada, 2FA para jobs de servidor, auditoria de toda agenda criada ou editada, segredo por app nas rotas chamadas | Cliente final sem limite queima a franquia do dono; job de servidor é execução remota de código | Cota rígida demais frustra o "infinitos usos" |
| Integrations and automation | Três famílias de gatilho: tempo, chamada de API (webhook de entrada com segredo) e evento do próprio Play (deploy terminou, app instalado) | É o modelo das Routines e do ChatGPT | Webhook de entrada é superfície pública nova; a auditoria de setembro listou API pública como desvio |
| Collaboration / notifications | Aprovação como espera guardada no banco, com prazo, lembrete e ação padrão ao expirar; entrega por push, Telegram ou WhatsApp | O celular aprova; a execução fica na VPS | Aprovar por mensagem de chat não é prova criptográfica |
| Discovery | Filtros de execução por app, origem, estado e cliente final; busca por identificador externo | Com milhares de agendas de clientes, achar a que falhou é o trabalho principal | Paginação e índice no banco desde a Onda 1 |
| Implementation leverage | Reaproveitar `CertJob`/`policy.ts` (backoff 1m→24h) como modelo da retentativa; reconciliador de 60 s do hosting como batida dos tenants; relay SSE do desktop para o celular | Menos peça nova | O modelo de `CertJob` é específico; generalizar sem quebrar a Phase 2 |

## Operational Surface Map
| Object | Parent / owner | Lifecycle states | Required actions | Management surface | Empty / error states | Bucket |
|---|---|---|---|---|---|---|
| Batida (marca-passo) | instalação | batendo, atrasada, parada | instalar no wizard, reparar, ver última batida e batidas perdidas | Configurações › Sistema › Marca-passo; card de saúde no Início | "o marca-passo não está batendo" + comando de reparo; core fora do ar | Core (Onda 1) |
| Execução | agenda (ou tarefa do sistema) | na fila, rodando, ok, falhou, retentando, pulada, perdida, esperando aprovação, cancelada, estourou o tempo | listar, filtrar, abrir detalhe com saída e duração, retentar, cancelar; não se edita nem exclui (registro imutável, retenção a definir) | Execuções (global) e Apps › {app} › Execuções | nenhuma execução ainda; falha com saída; perdida por reinício | Core (Onda 1) |
| Tarefa do sistema | instalação | ativa, pausada | ver, pausar, rodar agora; não cria nem exclui | Execuções › filtro "Sistema" | certificado sem retentativa; backup falhou | Core (Onda 1) |
| Agenda declarada pelo app | app (manifest) | ativa, pausada pelo dono, pausada pela cota, removida na atualização | ver, pausar, retomar, rodar agora, sobrescrever fuso; não exclui (vem do manifest) | Apps › {app} › Agendas | nenhum app declarou agenda (com link para o guia do dev); rota respondeu erro; segredo inválido | Recommended MVP (Onda 2) |
| Fila do app | app | consumindo, pausada | ver profundidade, pausar consumo, reprocessar falhas, esvaziar com confirmação | Apps › {app} › Filas | fila vazia; mensagem em falha definitiva | Recommended MVP (Onda 2) |
| Worker do app | app (manifest) | parado, rodando, crash-loop | ver estado, reiniciar, ver logs | Apps › {app} › Workers | nenhum worker declarado; crash-loop com aviso | Recommended MVP (Onda 2) |
| Canal de aviso | dono | ativo, pausado, quebrado | adicionar (push do aparelho, bot do Telegram, número do WhatsApp), testar, pausar, remover | Configurações › Avisos | nenhum canal (convite para instalar o painel no celular); push expirado; bot bloqueado; painel só-HTTP sem push | Recommended MVP (Onda 3) |
| Regra de aviso | dono | ativa, pausada | escolher eventos por canal, editar, pausar, remover | Configurações › Avisos | nenhum evento escolhido (padrão sugerido: falhas e aprovações) | Recommended MVP (Onda 3) |
| Aprovação | execução | pendente, aprovada, rejeitada, expirou | aprovar, rejeitar, ver contexto e prazo, ver histórico | Aprovações (painel e celular), botão no Telegram/WhatsApp | nada pendente; expirou e aplicou a ação padrão | Recommended MVP (Onda 3) |
| Aparelho | dono | ativo, revogado | parear (instalar o painel e aceitar push), renomear, revogar | Configurações › Avisos › Aparelhos | nenhum aparelho; permissão negada no navegador | Recommended MVP (Onda 3) |
| Automação do dono | dono | rascunho, ativa, pausada, arquivada | criar, editar, duplicar, pausar, arquivar, restaurar, excluir, rodar agora | Automações | nenhuma automação (com modelos prontos); alvo inválido; IA sem franquia | Optional V1 (Onda 4) |
| Job de servidor | dono | ativo, pausado, arquivado | criar e editar com 2FA, pausar, arquivar, excluir, rodar agora | Servidor › Jobs | nenhum job; comando falhou; estourou tempo ou memória; recusado por política | Optional V1 (Onda 4), sujeito à pergunta 1 |
| Agenda do cliente final | app + identificador externo do cliente | ativa, pausada pelo cliente, pausada pela cota, pausada pelo dono, excluída | criar, listar, editar, pausar, excluir pelo SDK dentro do app; o dono vê agregado e pausa por app ou por cliente | dentro de cada app; no painel, Apps › {app} › Agendas de clientes | o app não usa o SDK; cota do cliente estourou; linguagem natural não virou agenda válida | V2 / Later (Onda 5) |
| Cota | instalação, app, cliente final, plano de hospedagem | dentro, perto do limite, estourada | definir, ajustar, ver consumo | Configurações › Limites; Apps › {app} › Limites; CLI do hosting para planos | sem limite definido (padrão a decidir); estourada pausa e avisa | Core para app (Onda 2); V2 para cliente final (Onda 5) |
| Executor (desktop × VPS) | agenda | VPS, desktop, quem estiver de pé | escolher e ver quem executou | Apps › {app} › Agendas, coluna "onde roda" | os dois offline; os dois executaram (deve ser impossível) | V2 / Later (Onda 6) |

**Início no celular.** Pela regra de widgets de gestão do projeto, a tela inicial
do painel instalável deve ter de 3 a 6 blocos, com um dominante. Candidato:
**Precisa de você** (aprovações pendentes e falhas não vistas) como bloco focal,
seguido de saúde do marca-passo, apps com problema e últimas execuções.

## Missing Management Surfaces
- Nenhuma das superfícies acima existe hoje. A navegação atual do painel
  (`apps/panel/lib/nav-items.ts:30-38`) tem Apps, Catálogo, Repositório,
  Domínios, Serviços e Configurações; não há lugar para Execuções, Automações,
  Aprovações nem Avisos.
- Retenção de execuções: o registro é imutável, mas sem retenção a tabela cresce
  sem fim. A auditoria usa 90 dias (decisão pré-fechada); a das execuções está em
  aberto.
- O usuário final gerencia as próprias agendas dentro do app, não no painel.
  Isso exige que o SDK entregue listar, editar, pausar e excluir, não só criar.
- O cliente da hospedagem não tem acesso à VPS: as cotas do plano precisam de
  superfície no dashboard do aioson.com ou na CLI do hosting.

## Likely MVP Shape
- Core: Onda 1 inteira (batida, motor, execuções, tarefas do sistema migradas) e
  as cotas por app.
- Recommended MVP: Onda 2 (agendas, filas e workers do app, provados com o
  atendimento) e Onda 3 com push e Telegram primeiro; WhatsApp depois da
  pergunta 4.
- Not enough evidence yet: automações do dono e jobs de servidor (Onda 4),
  agendas de cliente final (Onda 5), executor desktop × VPS (Onda 6).
  Nenhum cliente foi ouvido sobre elas; a decisão D2 as coloca no escopo, mas a
  ordem e o tamanho dependem das perguntas 1, 9, 11 e 17.

## Discussion Questions
- [decision-required] Jobs genéricos de servidor cabem em RULE-refound-04 ou a
  regra precisa ser emendada (pergunta 1 do briefing)?
- [decision-required] Quem executa quando o app está no desktop e na VPS
  (pergunta 3)?
- [decision-required] Qual caminho de WhatsApp (pergunta 4)?
- [research-able] Cron do sistema ou timer do systemd nas imagens que o
  `install.sh` suporta (pergunta 5)?
- [testable] Push web no iPhone com o painel instalado (pergunta 12).
- [decision-required] Cotas padrão por camada (pergunta 9).

## Do Not Pull Into MVP Yet
- Agentes de vários passos com ferramentas (Onda 7).
- App nativo Android/iOS.
- E-mail como canal de aviso.
- Editor visual de workflows no estilo n8n.
- Gatilhos de serviços externos (Gmail, Slack, GitHub) como nas tarefas da
  OpenAI: o Play não tem conectores desses serviços hoje.
- Agendas com precisão de segundos.

## Recommendation
Proceed to product definition? **only after questions.** As Ondas 1 e 2 podem ir
ao @product assim que as perguntas 2, 5, 6, 7 e 17 forem respondidas. As ondas 3
a 6 precisam também de 1, 3, 4, 8, 9 e 11 e do protótipo das telas novas
(G7 do briefing). A expansão não muda a classificação MEDIUM do projeto por
onda, mas o conjunto das sete ondas é um programa, não uma feature.
