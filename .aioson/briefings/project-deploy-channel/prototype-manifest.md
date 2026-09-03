---
feature: project-deploy-channel
status: approved
prototype: .aioson/briefings/project-deploy-channel/prototype.html
identity: .aioson/context/identity.md
design_skill: aioson-play-os-ui
references: declined
created_at: "2026-09-03"
approved_at: 2026-09-03T05:04:00.633Z
---

# Prototype manifest — Canal Projetos

## O que este protótipo é

Um **card Deploy no detalhe do app instalado**, exibido apenas para
`installSource: github`, com os seis estados que ele alcança e o gate de
produção. **Não é uma tela nova**, e essa é a decisão que o round 1 de
refinamento fixou (F1): a superfície estende
`apps/panel/app/(panel)/apps/[slug]/page.tsx`, ocupando a posição simétrica ao
card Atualizar que já é renderizado quando `app.installSource === 'marketplace'`.

O protótipo mostra o card **dentro** do detalhe do app, com as seções vizinhas
esmaecidas, porque a pergunta que ele responde é de encaixe e não de composição
isolada.

## Sistema visual

`design_skill: aioson-play-os-ui`, declarado em `.aioson/context/project.context.md`
e instalado em `.aioson/installed-skills/aioson-play-os-ui/`. Não houve escolha
de engine: o projeto tem uma e o protótipo usa só ela.

`identity: .aioson/context/identity.md` (escopo de projeto). Não existe registro
feature-owned, e não inventei um. Para esta superfície a ausência não pesa: o card vive dentro
de uma página existente, então o sistema visual vinculante é o CSS real do
painel. Os tokens vieram verbatim de `apps/panel/app/globals.css`, que declara na
própria origem que foi gerado a partir das referências deste skill.

`references: declined` — não pedi referências visuais. Esta não é superfície de
argumento estético: é um card operacional dentro de um painel que já existe, e
copiar o painel é exatamente o resultado desejado.

**Light é o default**, com dark disponível pelo mesmo `data-theme` do painel. É a
decisão de UX já aprovada no gate do projeto (`CLAUDE.md`), não preferência
minha.

## Visual direction

- Register: operate
- Thesis: a tela constroi uma decisao de publicar, nao exibe um historico; quem olha nao escreveu o codigo e precisa de o-que-entrou, e-seguro e para-onde nessa ordem
- Anti-goals: feed de commits; dashboard de KPI; wizard de varios passos; card generico de SaaS; alerta vermelho permanente
- Composition signature: a coluna de identificador de tarefa que existe reservada mesmo vazia, com os dois casos renderizados lado a lado

**Por que register `operate`.** Esta superficie nao argumenta esteticamente. E um
card operacional dentro de um painel que ja existe, e o dono chega nela para
decidir publicar ou esperar. O eixo premium de um register operate e precisao,
nao ornamento: face de trabalho entregue, token no lugar de literal, ritmo na
grade, todo estado alcancavel marcado, e chrome do navegador tematizado da
propria paleta.

**Por que a tese muda a composicao.** Uma tela que apresente pendencia, seguranca
e destino como tres blocos de peso igual ja falhou, porque a decisao tem ordem
natural. Por isso o card e vertical e hierarquico: contagem no topo, exigencia de
migrate como interrupcao logo abaixo, escolha de ambiente, e so entao a acao.

**Por que cada anti-goal.** Um *feed de commits* empurra a decisao para fora da
tela, e a unidade aqui e a entrega sinalizada. Um *dashboard de KPI* seria
decoracao sobre nada: nao ha metrica, ha uma decisao binaria com pre-requisito.
Um *wizard* transformaria dois cliques em cinco para quem nao configura nada. Um
*card generico de SaaS* falha o teste de substituibilidade: se trocar "Deploy"
por "Assinatura" e a tela seguir fazendo sentido, ela nao e desta feature. E um
*alerta vermelho permanente* gastaria o vermelho na exigencia de migrate, que e
informacao, deixando a falha real sem cor propria e o estado em dia parecendo
erro silencioso.

**Composicao.** Card unico, largura da coluna de conteudo do detalhe do app, sem
container aninhado. Profundidade so por borda e sombra de 1px, igual aos cards
vizinhos. O gate e a unica superficie flutuante, e e onde a sombra maior aparece,
porque e o unico momento em que algo bloqueia o resto.

## Estados renderizados

| # | Estado | Origem |
|---|---|---|
| 1 | Pendência acumulada, papel OWNER/ADMIN | F3: duas ou três mais recentes, o total, e o controle para ver as demais |
| 2 | Projeto em dia | F5: o card **permanece**, com a data da última publicação. Sumir tornaria a ausência ambígua |
| 3 | Papel `MEMBER` | AC-pdc-13 e RULE-pdc-06: a ação de produção não é oferecida e a razão é dita; publicar em teste continua disponível |
| 4 | Publicação em curso | Estado de carregamento com `aria` e botão desabilitado |
| 5 | Falha de deploy | AC-pdc-09: a pendência inteira é preservada e a causa é exibida |
| 6 | Artefato reprovado no checksum | AC-pdc-14 e RULE-pdc-09: a falha é atribuída à verificação, não ao app |

O gate de produção é modal do design system, nunca `confirm` nativo
(`.aioson/rules/status-change-confirmation.md`), e carrega os quatro elementos do
gate do deploy remoto do Play desktop, que RULE-pdc-08 exige por paridade:
passos irreversíveis, saída de status antes de publicar, backup a confirmar, e a
classificação do que muda. O botão de publicar só habilita depois da confirmação
do backup.

## Anatomia da linha de notificação

A linha é uma grade de quatro colunas: marcador, mensagem com autor e commit,
**identificador de tarefa**, e o quando. A terceira coluna **existe mesmo vazia**,
e o protótipo mostra os dois casos de propósito: duas entregas com tarefa
vinculada e uma sem.

Isso não compromete escopo. O link de tarefa (Trello, Jira ou Flow Deck) é
questão aberta 9 do briefing e decisão do @product. O que a anatomia garante é
que, se ela for aceita, o campo cabe sem redesenhar a lista.

## Core interactions

O que o protótipo vincula como interação, e onde o PRD promete cada uma. Só isto
é contrato de interação; o resto do manifesto é registro de decisão e medição.

- `habilita o canal` — o dono liga o canal num app `installSource: github` (AC-pdc-01)
- `card Deploy` — a superfície onde a decisão acontece, no detalhe do app (AC-pdc-05)
- `última publicação em produção` — o recorte que define o que está pendente (AC-pdc-05)
- `ver as demais` — o controle que abre as entregas além das mais recentes (AC-pdc-05)
- `exige migrate` — a declaração do dev, exibida antes da escolha (AC-pdc-08)
- `escolha de ambiente` — teste ou produção, com consequências distintas (AC-pdc-06, AC-pdc-07)
- `publicar em ambiente de teste` — publica sem consumir a pendência (AC-pdc-06)
- `publicar em produção` — publica consumindo, atrás do gate (AC-pdc-07, AC-pdc-08)
- `confirmação do backup` — o que habilita o botão dentro do gate (AC-pdc-08)

## Runtime matrix

Um arquivo, seis estados ancorados. As rotas sao ancoras reais dentro do
prototipo, verificaveis abrindo o arquivo.

- entrada: prototype.html#pendencia
- gate de producao: prototype.html#gate
- em dia: prototype.html#em-dia | state=empty
- papel member: prototype.html#papel-member | state=disabled
- publicando: prototype.html#publicando | state=loading
- falha no deploy: prototype.html#falha-deploy | state=error
- artefato reprovado: prototype.html#falha-checksum | state=error

A entrada e o estado de pendencia acumulada, porque e o unico em que o card pede
uma decisao. Os demais sao desfechos dela ou a ausencia dela.

## Quality evidence

- Verdict: pass
- Evidence: .aioson/context/features/project-deploy-channel/visual-evidence.json
- Craft: 2/4
- Runtime: measured em Chromium, desktop e mobile, com contraste e alvo de toque
- Routes: 7

As sete rotas sao as ancoras da Runtime matrix acima, todas verificadas na
passada de runtime. Foi essa passada que encontrou o achado descrito a seguir,
invisivel na medicao estatica.

## O que a medição de runtime encontrou, e que não era do protótipo

A primeira passada com `--runtime` reprovou **43 elementos por contraste**. A
investigação mostrou que quase nada disso era defeito deste protótipo: era o
sistema de tokens do painel, medido pela primeira vez.

| Token | vs fundo claro | vs card claro | tema escuro |
|---|---|---|---|
| `--color-muted` | **2.32** | **2.54** | **2.30** |
| `--color-primary` / `success` | **2.09** | **2.28** | 7.59 |
| `--color-warning` | **1.97** | **2.15** | 8.05 |
| `--color-info` | **1.65** | **1.81** | 9.57 |
| `--color-danger` | **3.45** | **3.76** | 4.60 |

O exigido para texto normal é 4.5:1.

**A causa é de origem.** O `aioson-play-os-ui` se declara *dark-first*, e o
projeto depois tornou o claro o default. Os acentos nunca foram re-resolvidos
para o fundo claro. `--color-muted` falha nos dois temas.

O caso mais grave era o **botão primário**: branco sobre o verde dá **2.28:1**, e
é a ação principal de toda tela do painel. A correção já existia dentro do
sistema — no tema escuro `--color-primary-fg` é `13 17 23`, que dá **8.31:1**
sobre o mesmo verde. O tema claro trocou por branco por reflexo, sem notar que o
fundo é o mesmo nos dois. O protótipo aplica o par que o sistema já prova.

Depois das correções: **zero falhas de contraste**, `tokens 100%`.

O que o protótipo mudou, e por quê, está em `.aioson/context/identity.md` na
seção de dívida. **A decisão de corrigir os tokens do painel é do @product com o
@dev**, não deste protótipo: aqui a mudança vale para esta superfície e serve de
evidência medida de que o par acessível existe.

## Achados do verificador recusados, com a razão

Dois avisos de `verify:artifact --kind=visual` não se aplicam a esta superfície.
Registro em vez de obedecer, porque obedecer aqui pioraria a tela.

**`status-flow-drag-and-drop`.** O detector casou com a cópia de exemplo, que
fala em board e cartões porque o app fictício é o Flow Deck. A regra vale para
fluxo de status recorrente que o usuário reordena. O card de deploy não tem fluxo
reordenável: tem uma pendência que só o deploy consome. Não há o que arrastar.

**`management-home-widgets`.** A regra vale para home de gestão, que abre com
widgets de decisão. Isto não é home, é um card dentro do detalhe de um app. E o
nó `vq-004` do próprio brain diz que container se justifica por agrupamento ou
estado; uma fileira de KPI aqui seria decoração sobre nada, que é literalmente o
anti-goal 2 declarado acima.

**Alvo de toque nos dois links de tarefa (`a 38x14`, `a 40x14`).** Sao links
inline dentro de um bloco de texto, que a WCAG 2.5.8 isenta explicitamente do
minimo de alvo. Estica-los para 44px quebraria o ritmo da linha de notificacao
sem ganho de acessibilidade. Os nove alvos que de fato importavam foram
corrigidos: `min-height` de 44px em botao e seletor de ambiente sob ponteiro
grosso, mantendo a densidade no mouse.

**`origination without a draw` e `cross-project palette repetition`.** Resolvidos,
não recusados. A acusação era que o acento verde teria vindo do prior do modelo.
Ele vem verbatim de `apps/panel/app/globals.css` (`--color-primary: 34 197 94`),
que é a cor do produto. Das três saídas que o aviso oferece, um `design:seed`
traria paleta diversificada, que é exatamente o contrário do necessário, e
`reference-identity-extract` exigiria referências que o dono não tem. A terceira
saída era a certa: o sistema estabelecido foi persistido em
`.aioson/context/identity.md`, com `scope: brand` e `source: intent`, e este
manifesto passou a vinculá-lo.

## O que este protótipo não cobre

- **A visão de conjunto** dos projetos que esperam decisão. O card resolve um app
  por vez, e a forma que dava panorama não foi a escolhida (lacuna 4 do briefing).
- **A tela de manutenção do draft no Play desktop**, que origina o sinal. Outro
  repositório, fora desta superfície.
- **Integração de backend.** Um protótipo aprovado vincula layout, estados
  visíveis e interação. Nunca prova integração.

## Dados

Todos inventados. Não existe projeto, entrega ou pendência em ambiente nenhum
ainda — é a lacuna 6 do briefing, registrada antes de eu escrever uma linha.
Nomes, commits, contagens e horários servem para exercitar o layout no caso real
(pendência com três entregas, autores diferentes, uma sem tarefa), não para
sugerir que o dado existe.

## Acessibilidade e movimento

Foco visível em todo controle, `aria-pressed` na escolha de ambiente,
`role="dialog"` com `aria-modal` e fechamento por `Escape` e por clique no fundo,
grade recomposta abaixo de 640px em vez de encolhida.
`prefers-reduced-motion` para o spinner do estado 4, seguindo o mesmo tratamento
que `globals.css` já aplica: a animação para num quadro visível em vez de sumir,
para quem pediu menos movimento continuar vendo o estado.

## Congelamento

`status: draft` enquanto o refinamento roda. Só `aioson briefing:approve . --slug=project-deploy-channel`,
executado pelo dono, muda para `approved` e torna este protótipo evidência
vinculante para o @product e para baixo.
