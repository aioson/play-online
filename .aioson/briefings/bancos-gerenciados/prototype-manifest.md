---
feature: bancos-gerenciados
status: approved
identity: .aioson/context/identity.md
surface_mode: operate
design_skill: interface-design
approved_at: 2026-10-12T22:30:15.630Z
---

# Prototype manifest — Bancos gerenciados

> Mock only — refresh resets, no backend. O protótipo mostra telas, estados e
> interações da bancada SQL (Onda 1), dos servidores na página Serviços e da
> etapa "Banco de dados" do assistente (Onda 2) e da bancada Redis (Onda 3), o
> escopo da decisão F14 da rodada 1. Ele não prova integração com o core, com o
> `apt`, com o systemd nem com servidores de banco reais.

## Design system decision

- Choice: `reuse`.
- Authorizing words: decisão F14 aceita na rodada 1 de refinamento
  (`refinement-feedback.applied-round1.json`, opção `prototipo-completo`), cujo
  texto diz "no sistema Tinta & Ouro".
- Scope: identidade de marca do projeto (`.aioson/context/identity.md`,
  `scope: brand`, Design-DNA v1 Tinta & Ouro, pele Aioson). Nenhuma identidade
  nova foi criada e nenhuma referência nova foi pedida.
- Consolidation: não se aplica (reuso).

## Visual direction

- Register: material, na postura de operação (vem da identidade; numa superfície de operar, o acabamento é precisão, não ornamento)
- Thesis: a bancada mostra primeiro em que modo você está e só depois os dados; o lacre de escrita à esquerda do espaço de trabalho fica em prata enquanto o banco está protegido e vira ouro, com o prazo escorrendo pela pauta, quando uma pessoa liberou a escrita
- Anti-goals: nada de clone de phpMyAdmin ou Adminer (tabela cinza, ícone de disquete, menu de cem opções); nada de editor de IDE com realce de sintaxe em arco-íris; nada de medidor em rosca ou velocímetro para memória e conexões; nada de vermelho em tela cheia para erro de SQL; nenhum azul estrutural nem ouro fora de marca, ação primária e gate
- Composition signature: toda tela da bancada abre com o lacre de modo na largura do espaço de trabalho, a árvore de origens à esquerda (servidor do Play, PostgreSQL instalado, container legado, conexão externa) e, à direita, editor e resultado nessa ordem
- Composition family: bancada de três regiões (árvore de origens · editor em abas · resultado em grade) dentro do shell do painel
- Material family: granulação estática tokenizada, degraus tonais tinta → superfície → superfície 2, profundidade por borda; sombra só no modal e na linha que levanta
- Motion family: retorno de estado apenas (o lacre enche ao liberar, a pauta do prazo escorre, a linha alterada pisca em pátina, o toast sobe); tudo para num quadro sob movimento reduzido

Detalhe das decisões acima:

- **Signature move: o lacre de escrita.** Uma faixa de modo com o compasso de
  2 px da identidade. Protegido: prata, cadeado fechado, "só leitura". Ao liberar
  (nome do banco digitado e senha de novo, F5), o compasso enche de ouro de cima
  para baixo, a faixa ganha a lavagem de ouro e uma pauta de cinco linhas mostra
  os dez minutos de escrita escorrendo. Quando o prazo acaba, a faixa volta para
  prata sozinha. Ouro aqui é gate, decisão humana, como manda a identidade.
- **Árvore de origens:** cada banco aparece sob a origem dele, e o rodapé da
  árvore diz quais bancos do sistema ficam ocultos (F6). A origem é a primeira
  coisa que o dono lê, porque decide o que apagar remove.
- **Servidores em linhas, não em cartões:** a página Serviços lista os
  servidores como linhas de uma tabela, com um medidor de 4 px até o teto de
  memória no lugar de rosca, e os sinais de atenção (F17) em cima.

## Screen inventory

| Core object | Route | Management surface | States demonstrated |
|---|---|---|---|
| Sessão da bancada SQL (banco aberto, abas, resultado) | `#/bancada` | abrir banco pela árvore, abas de SQL, executar, cancelar, exportar CSV, editar células, liberar e devolver escrita | populado, conectando, nenhum banco, erro de conexão, comando recusado (protegido e sistema), escrita aplicada |
| Consulta salva | `#/bancada`, gaveta "Consultas salvas" | salvar, abrir em aba, renomear, apagar | com consultas, biblioteca vazia |
| Banco no servidor | `#/bancada/servidor` (aba Bancos) | criar com nome validado, abrir na bancada, apagar avulso com dump automático; banco de app recusado com o motivo | reautenticação pendente, populado, gerando dump |
| Usuário de banco | `#/bancada/servidor` (aba Usuários) | criar com senha gerada mostrada uma vez, alterar acesso leitura/total, apagar | populado |
| Chave Redis do app | `#/bancada/redis` | navegar por prefixo e tipo, ver valor, editar TTL, apagar com desfazer, esvaziar prefixo com dump, console com lista permitida | populado, prefixo vazio, comando recusado |
| Servidor de banco | `#/servicos` + gaveta | instalar, reiniciar, trocar senha de admin, ver logs, desinstalar (recusado com apps; dados preservados por padrão) | instalado, não instalado, instalando com `apt` ocupado, fora, falha de instalação |
| Etapa "Banco de dados" do assistente | `#/instalar/agenda-clinica` | instalar o PostgreSQL e continuar, ver o Redis do app, conexão externa com teste | servidor ausente, instalando, pronto, instância hospedada, falha |
| Banco do app e Redis do app | `#/apps/crm`, `#/apps/atendimento` | abrir na bancada, baixar dump, aplicar migrations, ver o Redis do app | com banco, com Redis, sem Redis |

## Core interactions

`abrir-banco-na-arvore`
`executar-sql`
`cancelar-consulta`
`recusar-escrita-protegida`
`recusar-banco-do-sistema`
`liberar-escrita`
`devolver-protegido`
`editar-celula-e-aplicar`
`exportar-csv`
`salvar-consulta`
`abrir-consulta-salva`
`apagar-consulta-salva`
`reautenticar-visao-servidor`
`criar-banco`
`apagar-banco-com-dump`
`criar-usuario`
`alterar-acesso-usuario`
`apagar-usuario`
`navegar-chaves-redis`
`editar-ttl`
`apagar-chave-com-desfazer`
`esvaziar-prefixo-com-dump`
`console-redis`
`instalar-servidor`
`reiniciar-servidor`
`desinstalar-servidor`
`instalar-e-continuar-no-assistente`
`testar-conexao-externa`
`abrir-na-bancada-pelo-app`
`baixar-dump`
`aplicar-migrations`
`trocar-tema`

## Runtime matrix

- entry: `#/bancada`
- loading: `#/bancada?state=loading`
- empty: `#/bancada?state=empty`
- error: `#/bancada?state=error`
- success: `#/bancada?state=aplicado`
- servidor: `#/bancada/servidor?state=liberado`
- redis: `#/bancada/redis`
- servicos: `#/servicos`
- servicos-fora: `#/servicos?state=fora | state=error`
- assistente: `#/instalar/agenda-clinica`
- assistente-hospedada: `#/instalar/agenda-clinica?state=hospedada`
- app: `#/apps/crm`

## Refinement budget

- Choice: refine.
- Authorizing words: "Continuar refinando" (resposta do dono à pergunta de
  continuação, 12/out/2026).
- Cycle: 1 de 1 consumido (inspecionar → consertar → verificação final),
  encerrado em 12/out/2026. Outro ciclo precisa de novo pedido explícito.

## Quality evidence

- verdict: pass
- evidence: .aioson/context/features/bancos-gerenciados/visual-evidence.json
- craft: 4/4
- runtime: measured
- routes: 12

Medição final de 2026-10-12T22:11:17Z (`kind=visual --runtime --screenshots`):
precisão de operação 100/100 (barra 60; tipo, tokens, ritmo, estados, chrome,
sinais e dialeto todos no grau máximo), 12 rotas da matriz em celular e desktop
(24 execuções), estados loading, empty, error, disabled e focus presentes,
fonte entregue, 6 superfícies do navegador tematizadas, tokens 100%, nenhum
espaço fora da grade, nenhum problema de contraste, nenhum transbordo
horizontal, nenhum alvo de toque abaixo de 44 px no celular, nenhum sinal de
geração e nenhum travessão na prosa. O marcador `data-aioson-primary` está na
dobra da bancada.

Avisos que ficam, com o motivo:

- **Acabamento material 2/7 (granulação e mistura).** A identidade fixa uma
  estratégia de profundidade só: borda. Sombra existe só no modal e na linha
  que levanta, e camadas, vidro e desfoque estão fora (`identity.md`, Radius &
  depth). O acabamento que a superfície tem é granulação tokenizada, degraus
  tonais, lavagens por papel (prata no lacre protegido, ouro na escrita, aviso
  na linha perto do teto) e a máscara da pauta do prazo. Subir o número exigiria
  sombra em camadas ou desfoque, que a identidade proíbe.
- **Repetição de paleta com o projeto "panel" (Δ1°).** É a mesma identidade de
  marca, de propósito: este protótipo é uma área do próprio painel e reusa o
  Design-DNA Tinta & Ouro (`.aioson/context/identity.md`, decisão F14).

Checagens do ciclo de refinamento (12/out/2026):

- **Medição inicial:** craft 4/4, mas com avisos: lavagens declaradas e nunca
  aplicadas (`--wash-aviso`, `--wash-neutro`), um rótulo acima de título nos
  modais de decisão, a grade estourando a largura no desktop, alvos de toque
  pequenos no celular (links em linhas e etapas do assistente), o campo de
  edição de célula sem semântica de entrada e a ausência de marcadores de
  indicador.
- **Passada única de polimento:** lavagem prata no lacre protegido e de aviso na
  linha perto do teto; o rótulo "Decisão sua" saiu dos modais (a borda em ouro
  já marca o gate); a consulta inicial cabe no espaço de trabalho e tabelas
  largas rolam dentro da grade; alvos de 44 px no celular; o campo de célula
  ganhou `inputmode`, `maxlength` e `autocomplete="off"`; as métricas do Redis
  e o bloco "Pede atenção" ganharam nomes que dizem o que são (métricas,
  indicadores de atenção); a pauta do prazo ganhou borda suave, para o ouro
  escorrer.
- **Microinterações da assinatura** (todas param sob movimento reduzido):
  1. `enche`: ao liberar a escrita, o compasso do lacre enche de ouro de cima
     para baixo;
  2. `escorre`: a pauta do prazo perde ouro a cada segundo, com a borda da
     frente esmaecida;
  3. `devolve`: no fim do prazo, o lacre volta para prata sozinho e o toast
     avisa;
  4. `flash`: a linha alterada pisca em pátina depois de aplicar.
- **Tour** de cinco passos com `?` persistente, cada passo ancorado numa região
  com `data-aioson-tour` e traduzido de uma promessa (PROM-05, PROM-05, PROM-04,
  PROM-06, PROM-05).
- **Revisão de primeiro contato** (agente sem contexto, só o que a tela mostra):
  descreveu a bancada, a visão do servidor, o Redis, Serviços, o assistente e as
  fichas de app como o briefing promete. Nenhuma divergência bloqueante. As 17
  confusões apontadas viraram 14 consertos:
  - o pedido de senha diz quantos bancos e usuários há atrás dele e que a
    confirmação vale 10 minutos só ali;
  - as abas de servidor e de seção têm papel de aba;
  - a nota do MySQL diz "quando o banco do próprio painel é PostgreSQL";
  - esvaziar o servidor inteiro aparece como ação de administrador, e o console
    explica que o FLUSHDB não roda como o app;
  - as métricas do Redis estão em linguagem de dono ("apaga as menos usadas",
    "nunca apaga sozinho");
  - o PostgreSQL não instalado não mostra versão;
  - as ações do alerta têm nomes distintos;
  - o Auth tem link;
  - a árvore diz "avulso, sem app" e "Container · criado antes dos servidores";
  - o selo "novo" sai do nome do link;
  - abrir pela ficha do app expande só aquele banco;
  - "Aplicar migrations" fica desativado sem pendência (o Flow Deck tem uma
    pendente para demonstrar);
  - o assistente avisa que o servidor de fila está em 91% do teto.

  Ficaram como limitação as que são da navegação atual do painel ("Serviços" no
  grupo Publicar e "Catálogo" abrindo direto um app).
- **Roteiro no navegador** (`walkthrough-prototipo.json`, relatório em
  `.aioson/briefings/bancos-gerenciados/browser/bancos-gerenciados-prototipo.json`):
  144 de 144 passos ok depois do polimento, com PROM-01 a PROM-06 demonstradas.
  O roteiro cobre:
  - o tour;
  - o assistente instalando o PostgreSQL e o app;
  - Serviços (indicadores, detalhes, desinstalar recusado com app vinculado,
    MariaDB que não se desinstala, nota do MySQL);
  - a bancada (escrita recusada no protegido, banco do sistema recusado,
    liberação com nome errado e certo, UPDATE, edição de célula com
    confirmação, CSV, consulta salva, volta ao protegido);
  - a visão do servidor (senha, banco de app recusado, nome inválido, criar
    banco);
  - o Redis (valor, console recusando CONFIG, liberar, apagar com desfazer);
  - a instância hospedada com teste de conexão;
  - a ficha do app abrindo a bancada;
  - os estados de carregando, vazio e erro;
  - o PostgreSQL fora;
  - a instalação pela página Serviços com o `apt` ocupado;
  - a troca de tema.
- **Defeitos de interação achados pelo roteiro e corrigidos:**
  - o toast interceptava o clique em "Executar" (agora não captura clique,
    salvo no botão "Desfazer");
  - o erro da URL sumia no blur e o clique em "Testar conexão" caía fora do
    botão (agora o erro some ao digitar);
  - a rota `?state=senha` zerava a senha confirmada a cada redesenho.
- **Capturas** conferidas da bancada em 1440 × 900 e 390 × 844.
- **Limitações declaradas:**
  - mock em memória (recarregar zera);
  - o SQL entende SELECT com WHERE, ORDER BY e LIMIT, UPDATE, INSERT, DELETE,
    DROP/TRUNCATE e SHOW TABLES, sem JOIN;
  - o CSV e o dump baixam um arquivo local de amostra;
  - a instalação do PostgreSQL é uma sequência temporizada, não o `apt`;
  - o link "Catálogo" abre direto o app de exemplo.
