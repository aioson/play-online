---
slug: project-deploy-channel
created_at: "2026-09-03"
updated_at: "2026-09-03"
source_plans: ["conversational", ".aioson/context/prd-project-deploy-channel.md"]
---

# Briefing — superfície do Canal Projetos

## Context

Este briefing roda **fora de ordem de propósito**, e é importante que quem o
leia depois saiba disso. A feature `project-deploy-channel` já tem PRD selado
(`sheldon_review: approved`, revisão hash-bound com `review_status: pass`). O
@planner foi acionado em seguida e **não conseguiu escrever plano**, por uma
razão que nenhuma reescrita de escopo resolve: toda saída observável da feature
passa por uma página que não existe.

O painel tem cinco superfícies hoje (`/apps`, `/install`, `/repository`,
`/domains`, `/settings`, em `apps/panel/lib/nav-items.ts:17-22`) e nenhuma delas
pode mostrar entrega pendente. E o design system do painel tem **dois
primitivos**: `apps/panel/components/ui/button.tsx` e `card.tsx`. Não há tabs.

Ou seja: a página de projeto não é variação de um padrão existente, é superfície
nova de verdade. O `workflow-runtime.md:16` já dizia que superfície visual exige
protótipo próprio aprovado **antes** de Product; a via correu fora de ordem e o
@planner é onde a conta chegou.

**O escopo do produto está selado e não se rediscute aqui.** As seis capacidades,
as nove regras de negócio e os catorze critérios de aceite do PRD são entrada
desta conversa, não pauta. O que este briefing enquadra é uma coisa só: **que
forma essa superfície deve ter** para que o @refiner produza o protótipo.

## Refinamento do dono — 2026-09-03

Quatro definições que chegaram depois do PRD selado e mudam o enquadramento
desta superfície. Nenhuma foi aplicada ao PRD: ele está selado e o @product está
barrado enquanto este briefing for `draft`. Ficam aqui porque é o artefato vivo.

**1. O canal atende só `installSource: github`.** Apps do Catálogo seguem com
Atualizar; o canal não é um modo deles. Estreita o escopo de forma relevante.

**2. O vocabulário se resolve assim, e vale cravar porque "projeto" estava
significando três coisas.** O **workspace é a empresa**, e é o `Project` do
aioson.com (`prisma/schema.prisma:337`, comentário `play-federation S1A`). O que
o dono chama de "projeto" no fluxo — a coisa que se desenvolve e se publica — é o
**app**, `installSource: github`, que pertence àquele workspace. Uma empresa,
vários apps. Não existe objeto intermediário, e não é preciso inventar um.

**3. Quem cadastra é o dono, não o push.** O dono do Play Online cria o projeto e
adiciona quem vai trabalhar nele. Isso **contradiz `CAP-pdc-project-registration`
como escrito** ("um push cujo projeto ainda não existe no workspace cadastra o
projeto ali, sem passo manual") e, de quebra, **fecha o furo de autorização**
levantado nesta mesma sessão: cadastrar deixa de ser efeito colateral de push e
volta a ser ato deliberado de quem tem o workspace.

**4. O botão de deploy mora no app instalado, não numa página nova.** O dono
clica dentro das configurações do app em `/apps`, com as mesmas opções do deploy
do Play local. E a notificação é uma triangulação: **workspace → repo do GitHub →
usuário que fez e notificou pelo Play dele**, disparada de uma aba na tela de
manutenção do draft no desktop.

O item 4 é o que mais mexe aqui, e está desenvolvido em `solution-options.md`.

**Round 1 de refinamento fechou os cinco itens como bloco único (F6).** O
@product reabre o PRD uma vez e aplica os cinco de uma vez: escopo restrito a
`installSource: github`, cadastro como ato do dono, superfície em card, correção
do fit de `CAP-pdc-staged-deploy` de `reuse` para `create`, e o `## Source
Coverage` das nove promessas. O @sheldon re-sela ao final. A alternativa
recusada era aplicar só os bloqueantes agora, o que faria o @planner planejar
contra um PRD que ainda diria que o push cadastra o projeto e que a superfície é
página própria.

## Problem

O cliente precisa decidir se publica. Para decidir bem, ele precisa de três
coisas ao mesmo tempo e no mesmo lugar: **o que entrou** desde a última
publicação em produção, **se é seguro** publicar agora (a entrega exige migrate?
o backup foi feito?), e **para onde** mandar (teste ou produção).

Hoje essas três coisas moram numa conversa de WhatsApp com o dev. O custo de
perder a segunda é o app quebrado em produção.

O problema de superfície, então, não é "listar commits". É **construir uma
decisão**: a página existe para levar alguém que não escreveu o código a um
julgamento informado sobre publicar ou esperar. Uma tela que apresente os três
elementos como três blocos de igual peso já falhou, porque a decisão tem uma
ordem natural e a tela precisa carregá-la.

## Proposed solution

**Decidido no round 1 de refinamento (F1, F2).** A superfície é um **card
Deploy no detalhe do app instalado**, exibido apenas para
`installSource: github`, e não uma página nova.

O encaixe é simétrico ao que já existe: `apps/panel/app/(panel)/apps/[slug]/page.tsx`
já compõe cards e renderiza o card **Atualizar** somente quando
`app.installSource === 'marketplace'`. O card Deploy ocupa a mesma posição para o
outro canal, então os dois passam a ter, no mesmo ponto da tela, a ação de trazer
versão nova — cada um pela sua via.

Card próprio, e não uma ação dentro do card Ações (F2). O nó `vq-004` aceita
container por limite de interação e por estado, e deploy tem os dois: pendência
acumulada, escolha de ambiente e um gate de confirmação. Nada disso cabe na
fileira de botões de disparo imediato que Ações abriga.

**Consequência que fecha o bloqueio do @planner:** estender página existente com
um card que espelha um card existente não é superfície nova. É reuso de padrão
estabelecido, dentro dos dois primitivos que `apps/panel/components/ui/` oferece.
A exigência de protótipo de tela cai. O que resta desenhar é o **gate de
produção**, que é componente e não tela, e que o design system ainda não tem.

As cinco formas avaliadas antes desta decisão, e o porquê de cada uma, seguem
registradas em `solution-options.md` como histórico. A forma escolhida é a que
aquele documento chama de D, reaberta depois do refinamento do dono: a recusa
original supunha que a unidade da tela era o commit, e a unidade é a
**notificação**.

## Themes

1. **Superfície de decisão** — o bloco que responde "publico agora?": pendência
   acumulada, exigência de migrate, escolha de ambiente, ação.
2. **Histórico de entrega** — os commits desde a última publicação em produção,
   com autor, mensagem e data.
3. **Gate de produção** — a confirmação com paridade ao gate do desktop: o que é
   irreversível, saída de status, backup a confirmar.
4. **Papel e permissão** — o que muda na tela entre `OWNER`/`ADMIN` e `MEMBER`.
5. **Estados vazios e de falha** — projeto em dia, workspace sem projeto, deploy
   falhado, verificação de checksum falhada.
6. **Lugar na navegação** — onde o canal aparece ao lado de Catálogo e
   Repositório.
7. **Autoria e rastreio da entrega** — quem fez cada commit e, eventualmente,
   para qual tarefa. Levantado pelo dono em 2026-09-03: o canal descreve bem uma
   equipe, com o techlead na ponta do Play Online e os devs convidados ao
   workspace. Vale registrar que essa leitura **não pede modelo novo** —
   `WorkspaceRole` já é `OWNER`, `ADMIN` e `MEMBER`, e `ProjectInvite` já cobre o
   convite; techlead lê como `ADMIN` e dev como `MEMBER`, que é exatamente a
   divisão que RULE-pdc-06 já fixou. O que **seria** novo é o commit carregar
   link de tarefa (Trello, Jira ou o próprio Flow Deck), e isso é escopo de
   produto, não deste briefing.

## Risks

| Risco | Por quê | Mitigação |
|---|---|---|
| ~~Inventar tabs por inércia~~ | **Dissolvido no round 1.** Com a forma decidida como card no detalhe do app, não há tabs a inventar e o design system segue com dois primitivos | — |
| Gate divergir do desktop | O gate do desktop tem quatro elementos (irreversível, saída de status, backup a confirmar, classificação). Um gate que mostre só "tem certeza?" quebra a paridade que o dono pediu e que RULE-pdc-08 fixou | É o único desenho que sobrou para o protótipo. Ele nasce com os quatro elementos, não como placeholder de confirmação |
| Pendência longa quebrar o card | Pendência é acumulativa por contrato (RULE-pdc-02), então várias entregas antes de uma publicação é o caso normal | **Resolvido no round 1 (F3):** o card mostra as duas ou três notificações mais recentes, o total, e um controle para ver as demais. Altura previsível, decisão sempre no campo de visão |
| Card desenhado só para o dono | O ator que motiva a feature é o dev contratado, papel `MEMBER`, que por RULE-pdc-06 não publica em produção | O estado de `MEMBER` é estado de primeira classe do card, não variação |
| Card sumir e virar ambiguidade | Se o card desaparecesse sem pendência, o dono não distinguiria "nada esperando" de "este app não é do canal" | **Resolvido no round 1 (F5):** o card permanece, com o estado "em dia" e a data da última publicação |
| Dívida de design system existente | O `verify:artifact` do projeto registra 38% de aderência a token e 42 espaçamentos fora da grade de 4px | O card e o gate nascem em token e na grade; não herdam o desvio |

## Identified gaps

1. **A autoridade visual encolheu, mas não zerou.** Com a forma decidida como
   card em página existente, não há tela a projetar. Resta o **gate de produção**,
   que é modal, e modal não existe em `apps/panel/components/ui/` (só `button` e
   `card`). É o que a rota de protótipo tem de cobrir.
2. ~~Não há primitivo de tabs~~ — **dissolvido no round 1**: a forma escolhida
   não usa tabs.
3. ~~Ninguém mediu a frequência de consulta ao histórico~~ — **dissolvido no
   round 1**: essa medição só existia para justificar o custo do primitivo de
   tabs, que não será pago.
4. **A visão de conjunto ficou sem dono.** O card resolve um app por vez. Ver de
   fora quais projetos esperam decisão não foi contemplado, e a opção que o
   resolvia (marca de pendência na lista de apps) não foi a escolhida. Fica
   registrado como ausência consciente, não como esquecimento.
5. **O PRD selado não tem `## Source Coverage`, e agora precisa ter.** Ele foi
   escrito sem briefing, então nunca houve promessa a cobrir. Reparar é ato do
   @product e reabre o selo do @sheldon.
6. **Nenhum dado real existe para povoar o protótipo.** Não há projeto, entrega
   ou pendência em ambiente nenhum; o protótipo do gate trabalhará com dados
   inventados e precisa declará-los como tal.

## Sources

Este briefing não tem pack sob `plans/`: `aioson briefing:sources . --json`
devolveu `packs: []`. As fontes são artefato canônico, código de produção
inspecionado nesta sessão e a conversa com o dono, e estão listadas como tal.

Artefato canônico (autoridade de escopo, não pauta deste briefing):
- `.aioson/context/prd-project-deploy-channel.md` — PRD selado,
  `sha256:55fff5cfd529b6e829503baff538a54820143ce1957a01e087d107832344baf9`
  conforme registrado por `review:prepare`
- relatório de revisão do @sheldon, hash de promoção
  `sha256:8a194caf500e723d941b4848212faf2ec81d0d2343fb59ffa973962a831ad56e` —
  origem do achado REVIEW-SPEC-007 e da rota de protótipo que este briefing serve

Código de produção consultado nesta sessão (grounding real):
- `apps/panel/components/ui/button.tsx`, `card.tsx` — o design system do painel
  inteiro, dois primitivos, sem tabs
- `apps/panel/lib/nav-items.ts` — as cinco superfícies existentes e a ausência de
  lugar para o canal
- `apps/panel/app/(panel)/apps/[slug]/page.tsx` — a fronteira mais próxima, que
  serve app instalado e não tem conceito de entrega pendente

Conversa:
- sessão com o dono em 2026-09-02 — origem do canal, do gate de migrate e do caso
  do dev contratado

Nenhuma busca web foi realizada nesta sessão.

### Source Promise Map

| PROM | Promise | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-pdc-01 | A superfície mostra o que entrou desde a última publicação em produção | conversa, sessão 2026-09-02 | AC-pdc-05 | Histórico visível sustenta a decisão de publicar | required |
| PROM-pdc-02 | A superfície mostra a exigência de migrate antes da escolha de ambiente | conversa, sessão 2026-09-02 | AC-pdc-08 | O pré-requisito chega antes da decisão, não no log depois | required |
| PROM-pdc-03 | O gate de produção tem os mesmos elementos do gate do desktop, em modal do design system | conversa, sessão 2026-09-02 | RULE-pdc-08 | Paridade de operação com o Play desktop | required |
| PROM-pdc-04 | Publicar em teste e em produção são ações distintas, com consequências distintas sobre a pendência | conversa, sessão 2026-09-02 | BR-pdc-03, BR-pdc-04 | Testar sem consumir o sinal é o que informa a decisão | required |
| PROM-pdc-05 | MEMBER não recebe a ação de produção, e a superfície diz que a limitação é de papel | conversa, sessão 2026-09-02 | AC-pdc-13 | O dev contratado opera sem poder de produção | required |
| PROM-pdc-06 | Projeto em dia e workspace sem projeto têm estados próprios, nenhum apresentado como erro | conversa, sessão 2026-09-02 | AC-pdc-12 | Vazio não é falha | required |
| PROM-pdc-07 | Falha de deploy e falha de checksum preservam a pendência e dizem a causa | conversa, sessão 2026-09-02 | AC-pdc-09, AC-pdc-14 | Uma tentativa não consome a entrega | required |
| PROM-pdc-08 | A superfície é a página do projeto, com aba de deploy e aba de commits | conversa, sessão 2026-09-02 | User flows | Forma de interação descartada no round 1: a superfície é card no detalhe do app. A promessa de escopo (decisão e histórico disponíveis) segue coberta pelos ACs, que nunca citaram abas | not_applicable |
| PROM-pdc-09 | O protótipo não herda a dívida de design system medida no projeto | conversa, sessão 2026-09-02 | — | Nasce em token e na grade de 4px | required |

`PROM-pdc-08` passou a **not_applicable** no round 1 de refinamento (F4). Estava
`deferred` enquanto a forma seguia em aberto; com a decisão pelo card no detalhe
do app, a forma que a promessa nomeia foi descartada, não adiada. Nenhum `AC-*`
cita abas, então o PRD não perde promessa: o que se perde é uma descrição de
interação que a prosa tinha adiantado sem decisão por trás.

## Open questions

**Resolvidas no round 1 de refinamento (2026-09-03).**

1. **[decision-required]** ✅ **Forma da superfície** — card Deploy no detalhe do app instalado, só para
   `installSource: github` (F1). Card próprio, não uma ação dentro de Ações (F2).
2. **[decision-required]** ✅ **Primitivo de tabs** — não se aplica: a forma escolhida não usa tabs.
3. **[decision-required]** ✅ **Lugar na navegação** — não se aplica: o canal não ganha entrada própria.
   O acesso é pelo app instalado, em `/apps`.
4. **[testable]** ✅ **Quantas notificações o card mostra** — as duas ou três mais recentes, o
   total, e um controle para ver as demais (F3).
5. **[testable]** ✅ **Estado de `MEMBER`** — o card permanece visível e a ação de produção não é
   oferecida, com a razão dita: falta papel, não falta entrega (F5 e AC-pdc-13).
6. **[research-able]** ✅ **Frequência de consulta ao histórico** — deixou de ser necessária: o dado
   só existia para justificar o primitivo de tabs.
7. **[decision-required]** ✅ **Reabertura do PRD** — bloco único (F6): o @product reabre uma vez e aplica
   os cinco itens juntos, com o @sheldon re-selando ao final. Discordância de
   qualquer item aparece na mesma passada, em vez de virar um segundo ciclo.
8. **[decision-required]** ✅ **Página própria ou card** — card, conforme a questão 1.

**Em aberto.**

9. **[decision-required]** O commit passa a carregar link de tarefa (Trello, Jira
   ou Flow Deck)? Levantado pelo dono em 2026-09-03. É escopo novo e cabe ao
   @product; este briefing registra só a consequência de superfície — a anatomia
   da linha de notificação nasce com folga para o identificador, e o protótipo
   mostra os dois casos. O Flow Deck é o app que a própria simulação instala,
   então essa integração seria o produto usando a si mesmo.
10. **[out-of-scope]** Rollback, aprovação por mais de uma pessoa e ambientes
   além de teste e produção. Já excluídos no PRD § Out of scope.
11. **[out-of-scope]** Visão de conjunto dos projetos que esperam decisão. A
   opção que a resolvia não foi escolhida; registrada na lacuna 4 como ausência
   consciente.

## Additional files

- `solution-options.md` — as cinco formas em detalhe, com o que cada uma resolve
  e o que cada uma custa.
