# Formas possíveis para a superfície do Canal Projetos

Cinco formas materialmente diferentes para a mesma promessa: levar o cliente a
uma decisão informada sobre publicar. Nenhuma delas altera escopo — todas
atendem os catorze critérios de aceite do PRD selado.

O eixo que mais separa as opções não é estético. É se a forma **obriga a
inventar um primitivo** num design system que hoje tem dois componentes
(`apps/panel/components/ui/button.tsx` e `card.tsx`).

---

## A — Página com duas abas: Deploy | Commits

A forma que a prosa do PRD usou para descrever a superfície.

**Resolve:** separação limpa entre decidir e auditar. Cada aba tem uma tarefa.
Escala bem se o histórico crescer muito, porque ele não disputa espaço com a
decisão.

**Custa:** o primitivo de tabs, que não existe. E tabs é um componente com
superfície de acessibilidade real — papel, foco por teclado, estado
selecionado, `aria-controls`. Feito às pressas dentro de uma página, vira
markup que a próxima tela copia errado.

**Quando vale:** se o histórico for consultado com frequência parecida com a da
decisão. Ninguém mediu isso (questão aberta 6).

---

## B — Página única em coluna: decisão em cima, histórico embaixo

A pendência, a exigência de migrate e as duas ações ocupam o topo. Abaixo, a
lista de commits que entraram desde a última publicação em produção.

**Resolve:** a ordem da leitura vira a ordem da decisão. O cliente encontra a
pergunta antes do material que a responde, e o histórico chega como contexto e
não como par da decisão. Zero primitivo novo: card e button bastam.

**Custa:** com pendência longa a página fica alta e a decisão sai do campo de
visão ao rolar. Mitigável mantendo o bloco de decisão fixo ou truncando a lista
com "ver todos".

**Quando vale:** se a decisão for o ato dominante e o histórico for a evidência
que a sustenta. É a hipótese que o problema descrito no briefing sugere.

---

## C — Lista de projetos com badge de pendência, mais página de detalhe

O canal ganha uma entrada na navegação que leva a uma lista. Cada projeto mostra
se tem entrega esperando. Clicar abre o detalhe, que pode ser B ou A por dentro.

**Resolve:** a pergunta "onde o canal mora", que nenhuma outra opção resolve
sozinha — hoje `nav-items.ts` tem cinco entradas e nenhuma serve. Também dá ao
dev contratado uma visão do que está pendente sem entrar projeto por projeto.

**Custa:** uma tela a mais. E precisa de um estado vazio próprio para workspace
sem projeto (PROM-pdc-06).

**Quando vale:** sempre que houver mais de um projeto no workspace, o que é o
caso esperado. Combina com B em vez de competir: C é a navegação, B é o detalhe.

---

## D — Faixa de pendência dentro de `/apps`, sem superfície nova

O projeto aparece como uma linha na tela de apps instalados, com a pendência
como aviso e o deploy como ação.

**Resolve:** custo mínimo e nenhuma navegação nova. O cliente já vai a `/apps`.

**Custa:** não acomoda o histórico de commits. PROM-pdc-01 e AC-pdc-05 pedem
autor, mensagem e data por commit desde a última publicação, e isso não cabe
numa linha de lista sem virar outra tela de qualquer jeito. Também mistura duas
coisas diferentes: app instalado de catálogo e projeto em desenvolvimento têm
ciclos distintos.

**Quando vale:** se o histórico fosse abandonado, o que contradiria o PRD
selado. Registrada por completude e para deixar explícito por que foi recusada.

---

## E — Duas rotas irmãs: `/projects/{slug}` e `/projects/{slug}/commits`

O que as abas fariam, feito pela URL.

**Resolve:** a mesma separação de A sem primitivo novo. Cada visão é
endereçável, compartilhável e recarregável, o que abas locais não dão de graça.
Alinha com o App Router do Next, que o painel já usa.

**Custa:** a troca entre as duas custa navegação, não um clique local. Se o
cliente for e volte com frequência, pesa.

**Quando vale:** se a separação de A for desejada mas o primitivo não for. É a
opção que mais se aproxima de A pelo caminho barato.

---

## Leitura do briefing

**B para a página, C para a navegação.** B põe a decisão onde a decisão começa e
não paga primitivo; C responde onde o canal mora, que é buraco real e não
preferência.

A e E ficam vivas: E é o caminho barato para quem quiser a separação de A, e A
só se justifica se a questão aberta 6 for medida e disser que o histórico é
consultado tanto quanto a decisão.

D é recusada por contradizer PROM-pdc-01.

**Isto é leitura, não decisão.** A escolha é do @refiner com o dono, e é a
primeira questão aberta do briefing.

---

## Anatomia da linha de commit (vale para A, B, C e E)

O dono levantou em 2026-09-03 a hipótese de o commit apontar para uma tarefa —
Trello, Jira ou o próprio Flow Deck. Isso é escopo de produto e não está
decidido, mas tem consequência de forma **agora**: uma linha desenhada só para
autor, mensagem e data não acomoda um identificador de tarefa depois sem
redesenho.

O protótipo deve desenhar a linha com folga declarada para esse identificador, e
mostrar os dois casos, com tarefa e sem. Isso não compromete escopo nenhum. É a
diferença entre uma anatomia que aceita o campo quando ele chegar e uma que
obriga a refazer a lista.

Vale a mesma nota para autoria: se a leitura de equipe se confirmar — techlead
na ponta do Play Online, devs convidados ao workspace — o autor do commit deixa
de ser adorno e vira informação de coordenação, porque diz a quem perguntar
sobre aquela entrega.

---

## Releitura após o refinamento de 2026-09-03

O dono definiu que o botão de deploy mora **dentro do app instalado**, nas
configurações, com as mesmas opções do deploy do Play local. Isso reabre a
opção D, que este documento tinha recusado, e provavelmente a torna a resposta.

A recusa de D dizia que ela "não acomoda o histórico de commits". Essa objeção
partia de um pressuposto que o refinamento derrubou: que a unidade da tela é o
**commit**. Não é. A unidade é a **notificação** — uma triangulação de workspace,
repositório e autor, disparada quando o dev declara que terminou. Uma lista de
notificações cabe num card. Um log de commits não cabia numa linha de lista, e
era disso que a recusa falava.

E o encaixe é simétrico ao que já existe. O detalhe do app
(`apps/panel/app/(panel)/apps/[slug]/page.tsx`) já monta cards: Ações,
Atualizar (só para `installSource: marketplace`), Banco gerenciado, Zona de
perigo, e o card de informação. Um card **Deploy**, exibido só para
`installSource: github`, ocupa exatamente o lugar que o card Atualizar ocupa
para o Catálogo. Os dois canais passam a ter, no mesmo lugar da tela, a ação de
trazer versão nova — cada um pela sua via.

**Consequência para a autoridade visual.** Estender uma página existente com um
card que espelha um card existente não é superfície nova: é reuso de padrão
estabelecido, dentro dos dois primitivos que o design system tem. Se o dono
confirmar essa forma, a exigência de protótipo próprio provavelmente cai, e com
ela o bloqueio do @planner. O gate de produção continua precisando de desenho,
porque modal não existe no design system — mas é um componente, não uma tela.

**O que ainda não tem lugar nessa forma:** a visão de vários projetos de uma vez,
que a opção C resolvia. Com o canal restrito a apps do GitHub e o deploy no
detalhe do app, a lista de apps instalados já é essa visão — desde que a
pendência apareça nela como marca. Vale confirmar isso junto com a forma.
