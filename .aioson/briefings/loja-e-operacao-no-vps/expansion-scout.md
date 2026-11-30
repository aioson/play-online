# Expansion Scout: a loja do Play chega ao VPS, e o dono opera sem SSH

> Material de discussão. Nada aqui é escopo aprovado.

## Why Scout

- **Trigger:** superfície operacional rica, com publicação, instalação, backup, avisos e deploy em uso repetido.
- **Prior expansion artifacts found:** nenhum para este slug. `.aioson/briefings/play-vivo/expansion-scout.md` existe, mas trata de outro tema.

## Possibility Map

| Candidate | User moment and mechanism | Before → after value | Evidence or hypothesis | Cost / downside | Bucket / disposition | Observable check |
|---|---|---|---|---|---|---|
| Relatório de compatibilidade antes de publicar | Na aba Loja do Deploy, o dev vê o que impede o app de rodar no VPS e o que fazer | O erro aparece para o dev no desktop, não para o cliente no VPS | Hipótese. O inventário do pacote já é revisto nessa aba (`aioson-play` `25340b07`) | Falso positivo trava publicação; precisa de saída manual | Recommended MVP | Rodar sobre os 35 apps e comparar com instalação real no bench |
| Marcar o app como testado no VPS | O dev publica e o Catálogo mostra que aquela versão já instalou num ambiente real | O cliente distingue o que foi verificado do que só passou na checagem estática | Hipótese | Exige um ambiente de prova; pode virar selo vazio | Optional | Selo aparece só depois de uma instalação registrada |
| Convenção de pasta persistente | O app grava em `data/`, e o Play preserva essa pasta ao atualizar, sem configuração | Atualizar deixa de ser arriscado por padrão | Evidência: o desktop já preserva `data/`, `uploads/`, `storage/`, `*.sqlite`, `*.db` e `.env*` (`aioson-play/src-tauri/src/app_package/install.rs:38-58`); 12 dos 35 apps têm `data/` hoje, e o uso real em produção segue a testar | Pode preservar lixo; não cobre app que grava em outro lugar e recebe o mesmo arquivo do pacote novo | Recommended MVP (finding F7) | Atualizar um app no bench e conferir que o arquivo sobrevive |
| Cópia antes de atualizar | Antes de trocar a versão, o Play faz um dump e uma cópia da pasta de dados | Uma atualização ruim tem volta | `dump-service` já faz cópia de segurança antes de remover | Disco; tempo de atualização | Recommended MVP | Forçar falha na migração e restaurar a cópia |
| Simulação de restauração | Periodicamente, o Play restaura a última cópia num banco temporário e registra o resultado | "Tenho backup" passa a significar "o backup funciona" | Hipótese, sem pedido do dono | Custo de disco e de CPU num VPS pequeno | Optional | Histórico mostra a última restauração comprovada |
| Um evento de falha para tudo | Deploy, certificado e crash geram o mesmo registro, que alimenta aviso e histórico | Aviso e tela não divergem | `attention.ts` e `server-signals.ts` já sinalizam dentro do painel | Exige unificar sinais que hoje são separados | Recommended MVP | Forçar uma falha e ver o mesmo evento no painel e no canal |
| Aviso de servidor caído | O aioson.com nota a falta de sinal da instalação e avisa o dono | O cliente sabe da queda que o próprio servidor não consegue relatar | Hipótese; o e-mail já existe em `aioson-com/lib/email.ts`, e o sinal periódico ainda não | Rota e tarefa novas no aioson.com; falso alarme em manutenção | Optional (finding F10) | Parar o core no bench e receber o aviso |
| Aviso com a ação | A mensagem traz o que falhou e o link para a tela que resolve | O cliente age sem chamar o dev | Hipótese | Link para o painel expõe o endereço na mensagem | Optional | Abrir o link e cair na tela do app certo |
| Publicar direto para um cliente | O dev publica e escolhe o VPS do cliente | Une a loja ao fluxo agência→cliente | PROM-14 de `play-online-refoundation`; o canal Projetos já tem o gate | Sobrepõe `project-deploy-channel`, que está em `qa_failed` | Not enough evidence yet | Decidir depois de fechar o QA daquela feature |

## Operational Surface Map

| Object | Parent / owner | Lifecycle states | Required actions | Management surface | Empty / error states | Bucket |
|---|---|---|---|---|---|---|
| Relatório de compatibilidade | Versão do app, publicador | gerado, aprovado, reprovado | ver e repetir; gerado, sem edição manual | aba Loja do Deploy no desktop | sem relatório; verificação falhou | Core |
| Elegibilidade ao VPS | Versão do app, publicador | ligada, desligada, recusada | ligar e desligar | aba Loja do Deploy no desktop | desligada pelo dev; recusada, com o motivo | Core |
| Declaração de dados persistentes | App, publicador | declarada, ausente | declarar no app; sem CRUD no painel, porque vem do pacote | leitura no detalhe do app | nada declarado; atualização recusa se não puder preservar | Core |
| Política de backup | App, dono do painel | ativa, pausada, com falha | criar, editar, pausar, remover | detalhe do app | sem política; destino inacessível | Core |
| Destino de backup | Instalação, dono do painel | ativo, inválido | criar, testar, editar, remover | Configurações | nenhum destino; credencial recusada | Core |
| Cópia de backup | Política | criada, restaurada, expirada | listar, baixar, restaurar; apagar expira sozinho | detalhe do app | nenhuma cópia; cópia corrompida | Core |
| Canal de aviso | Instalação, dono do painel | ativo, com falha | criar, testar, editar, remover | Configurações | sem canal; envio falhou | Core |
| Evento de falha | App ou instalação | aberto, resolvido | listar e reconhecer; gerado pelo sistema, sem criação manual | detalhe do app e Heartbeat | nenhum evento | Core |
| Deployment | App do canal Repositório | em andamento, publicado, falhou, revertido | listar e reverter | detalhe do app | primeiro deploy; reversão falhou | Recommended MVP |

## Missing Management Surfaces

- Hoje não existe tela para política de backup, destino, canal de aviso nem restauração.
- O histórico de deploy existe só para o canal Repositório e mostra as últimas 5 entradas, sem ação de reverter.
- A tela de auditoria continua só com uma contagem em Configurações, o que limita investigar uma falha ou uma restauração.

## Likely MVP Shape

- **Core:** verificação e loja por padrão, atualização que preserva dados, cópia antes de atualizar.
- **Recommended MVP:** relatório de compatibilidade no desktop, convenção de pasta persistente, backup agendado com restauração, evento único de falha com um canal de aviso.
- **Not enough evidence yet:** publicação direta para um cliente, selo de testado no VPS, simulação de restauração.

## Discussion Questions

- [decision-required] Isolar os apps antes de abrir para terceiros? (Pergunta 1 do briefing)
- [decision-required] Que pacote o VPS instala? O pacote protegido não tem amarra ao desktop pela leitura do código, mas o instalador do Online não o aceita hoje (Pergunta 2, finding F2)
- [decision-required] A regra do desktop, um campo no manifest ou os dois? (Pergunta 6, finding F7)
- [testable] Os apps gravam dentro da própria pasta em produção? (Pergunta 7)
- [decision-required] Qual o primeiro canal de aviso? (Pergunta 10)

## Do Not Pull Into MVP Yet

- Docker Swarm, Traefik, terminal web, vários servidores, Compose, templates abertos, API pública.
- DNS automático na Cloudflare e atualização do próprio painel, registrados como passo posterior.

## Recommendation

Proceed to product definition? **Only after questions.** O refinamento de 03/11/2026 respondeu à Pergunta 2 pela leitura do código e encontrou um defeito na instalação pela loja real (finding F3). Antes do PRD, o dono precisa decidir F1, F2 e F4, e F5 pode mudar a ordem das etapas.
