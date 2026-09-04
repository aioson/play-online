---
feature: painel-peles
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: .aioson/briefings/painel-peles/prototype.html
prototype_status: current
prototype_feature: painel-peles
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — Peles do painel Play Online

## Visão

O painel do Play Online passa a referenciar **slots**, não cores. Uma pele é um
bloco de valores para esses slots, trocável em runtime, e o painel abre na pele
**Aioson**, que aplica o Design-DNA Tinta & Ouro que o dono fixou para todo o
ecossistema. Sete outras peles ficam disponíveis para quem opera o VPS escolher:
três clássicas e quatro chamativas.

A troca é sempre só de pintura. Nenhuma pele adiciona ou remove tela, ação ou
estado, e a semântica de ciclo de vida de um app continua legível em todas.

## Problema e usuários

O painel de hoje tem uma paleta fixa herdada do skill `aioson-play-os-ui`, que
contradiz a autoridade visual declarada pelo dono em três eixos: matiz, calor e
polaridade. E ela reprova contraste justamente nos elementos mais usados. O botão
primário de toda tela mede 2,30:1, e o texto de metadados mede 2,33:1 em 143
usos espalhados por 39 arquivos. Os dois números foram recalculados nesta
revisão a partir dos valores em `apps/panel/app/globals.css`, pela fórmula da
WCAG 2, e a contagem de usos veio de uma varredura dos utilitários `muted` em
`apps/panel/app` e `apps/panel/components`. As duas famílias de fonte declaradas nunca chegam ao
navegador. O tema escuro pisca claro em todo render de servidor, porque o cookie
nunca é gravado.

- **Dono da instalação.** Opera todo dia numa superfície que não é a marca dele,
  com controles que mal enxerga no tema claro, e sem nenhuma forma de escolher
  outra aparência.
- **Desenvolvedor contratado.** Entra num painel que não parece o mesmo produto
  que o aioson.com e o Play do computador já adotaram.
- **Cliente final do dono.** Vê o portal, que hoje usa uma cópia dos mesmos
  tokens do painel e ficaria com o sistema aposentado depois da migração.
- **Agentes do projeto.** Construíam contra registros de identidade que
  discordavam entre si.

Uma repintura por cima disso seria um terceiro sistema de cor, não sobreviveria à
próxima feature e não seria reversível. Daí um contrato de slots com peles, e não
uma troca de paleta.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-pp-slot-contract | Toda cor do painel vem de um slot nomeado, e uma pele é um bloco desses slots trocável em runtime | Sistema, em todo render | required | É a fundação: sem ela, cada pele seria uma repintura e a próxima feature nasceria fora do contrato |
| CAP-pp-skin-aioson | O painel abre na pele Aioson, que aplica o Design-DNA, com o ouro reservado à marca, à ação primária e ao gate | Qualquer pessoa que abre o painel | required | É a assinatura do ecossistema e a primeira impressão do produto |
| CAP-pp-skin-catalog | O operador dispõe de oito peles, três clássicas e quatro chamativas além da Aioson, cada uma com tema claro e escuro | Operador, em Configurações | required | Pedido nominal do dono; nenhuma pele existe em um tema só |
| CAP-pp-skin-legacy | A paleta atual sobrevive como a pele Legado, com as correções de contraste que RULE-pp-08 enumera e nenhum outro valor alterado | Operador que quer voltar ao visual anterior | required | Torna a migração reversível sem manter o sistema antigo como autoridade |
| CAP-pp-appearance-surface | O operador pré-visualiza uma pele no painel inteiro, aplica, cancela ou restaura o padrão do produto, e alterna o tema | Operador, em Configurações › Aparência e pela barra do topo | required | É a capacidade central: sem superfície de escolha, as oito peles são inalcançáveis |
| CAP-pp-preference-persistence | A escolha de pele e tema é da pessoa, sobrevive à navegação e chega correta já no primeiro render do servidor | Sistema, a cada requisição autenticada | required | Corrige o tema que hoje pisca no SSR e evita reescolher a cada página |
| CAP-pp-contrast-floor | Toda combinação de pele e tema entregue cumpre o piso de contraste em texto, estado e anel de foco | Sistema, em toda tela | required | A dívida medida está nos elementos mais usados; sem piso por contrato ela volta na próxima pele |
| CAP-pp-voices-delivered | As faces de tipo declaradas por cada pele chegam ao navegador, com pilha de fallback declarada | Sistema, na primeira carga | required | Hoje nenhuma face é entregue e o painel renderiza a fonte padrão do sistema |
| CAP-pp-composition-preserved | Trocar de pele não altera nenhuma tela, ação ou estado, e a semântica de ciclo de vida do app continua distinguível | Operador que troca de pele | required | Promessa explícita do dono; é o que separa pele de redesenho |
| CAP-pp-nav-active-state | A navegação marca a seção atual e o link de administrar de cada app fica sempre visível, com alvo de toque adequado | Qualquer pessoa navegando no painel | required | Acessibilidade que o protótipo já carrega e que o painel não tem |
| CAP-pp-portal-skin | O portal do cliente usa o contrato de slots com a pele Aioson fixa, sem seletor | Cliente final do dono | required | O portal é uma cópia dos tokens do painel; sem isto ele fica no sistema aposentado |
| CAP-pp-mobile-shell | Navegação, abas e barra do topo quebrando linha no mobile, com alvos por largura de tela | Operador no celular | deferred | Comportamento de shell que o painel não tem (R1-D-21); roteado ao briefing visual do painel por decisão do dono |
| CAP-pp-custom-skin | Editor de pele ou cor customizável pelo cliente | Operador que quisesse derivar a própria paleta | not_applicable | O dono não pediu; a única cor editável hoje é a do portal, e o destino dela é outra decisão |

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-pp-01 | required | CAP-pp-skin-aioson; AC-pp-02, AC-pp-03 | Pedido verbatim do dono em `inputs/user-prompts.md` item 2; a pele Aioson é o DNA aplicado |
| PROM-pp-02 | required | CAP-pp-skin-catalog; AC-pp-04 | Grafite, Papel e Legado entregam as peles clássicas pedidas por nome |
| PROM-pp-03 | required | CAP-pp-skin-catalog; AC-pp-04 | Forja, Aurora, Cobalto e Solar entregam as peles chamativas pedidas por nome |
| PROM-pp-04 | required | CAP-pp-skin-aioson; AC-pp-02, AC-pp-11, AC-pp-13, AC-pp-14 | "Premium" não é observável sozinho; a promessa fecha pelo conjunto de critérios que a provam, conforme o achado F14 aceito |
| PROM-pp-05 | required | CAP-pp-slot-contract, CAP-pp-skin-catalog; AC-pp-01, AC-pp-04, AC-pp-05 | Direção selecionada pelo dono: oito peles sobre um contrato de slots, cada uma com os dois temas |
| PROM-pp-06 | required | CAP-pp-composition-preserved; AC-pp-08, AC-pp-09 | Preservação exigida pelo pacote promovido e confirmada no protótipo aprovado |
| PROM-pp-07 | required | CAP-pp-contrast-floor; AC-pp-06, AC-pp-07 | Piso por contrato, não por tela; `--foco` é slot separado por medição |
| PROM-pp-08 | required | CAP-pp-skin-legacy; AC-pp-10 | Reversibilidade da migração; definição mensurável fixada no achado F9 aceito e emendada em RULE-pp-08, onde o piso de contraste prevalece |
| PROM-pp-09 | required | CAP-pp-skin-aioson; AC-pp-02, AC-pp-16 | Aioson é a pele padrão e o tema padrão do produto é tinta, por decisão F1 |
| PROM-pp-10 | required | CAP-pp-skin-aioson; AC-pp-03 | Fidelidade ao DNA onde ele é assinatura |
| PROM-pp-11 | required | CAP-pp-nav-active-state; AC-pp-17 | Estreitada pela decisão F7: estado ativo e link de administrar entram nesta feature |
| PROM-pp-12 | required | CAP-pp-preference-persistence; AC-pp-13, AC-pp-14, AC-pp-15 | Contrato D3-5 do architect que a pele não pode quebrar, hoje descumprido |
| PROM-pp-13 | not_applicable | — | O dono não pediu editor de cor. `PortalConfig.primaryColor` é gravado e não é consumido por ninguém; retirar a coluna pertence à feature que decidir o destino de `apps/portal` |
| PROM-pp-14 | required | CAP-pp-appearance-surface; AC-pp-18, AC-pp-19, AC-pp-20, AC-pp-21 | Promessa acrescentada na rodada 2 pelo achado F5: a troca é a capacidade central |
| PROM-pp-15 | deferred | CAP-pp-mobile-shell | Decisão F7 do dono: o comportamento mobile do shell vai para o briefing visual do painel |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-pp-slot-contract | `apps/panel/app/globals.css` define dois blocos de tema (`:root,[data-theme='light']` e `[data-theme='dark']`) com valores `--color-*` em RGB, e `apps/panel/tailwind.config.ts` mapeia cada utilitário para eles | replace | Os dois blocos viram blocos por pele; o mapa de utilitários passa a apontar para os slots, preservando os nomes de classe para a migração ser troca de valor e não de markup |
| CAP-pp-skin-aioson | `apps/panel/app/globals.css` não tem conceito de pele: a paleta é fixa, navy e verde, com `--color-primary` em `34 197 94` | new | Bloco da pele Aioson com os valores do DNA calibrados, e ela como padrão do produto. A fronteira inspecionada é `globals.css`, que não tem nenhum conceito de pele |
| CAP-pp-skin-catalog | O único controle de aparência do painel é o `ThemeToggle` montado em `apps/panel/components/features/UserMenu.tsx`; a página de Configurações é uma pilha de cards sem card de aparência | new | Sete blocos de pele adicionais, cada um com os dois temas, e a lista alcançável a partir de Configurações |
| CAP-pp-skin-legacy | Os valores atuais de `apps/panel/app/globals.css` são exatamente o que a pele Legado precisa preservar | extend | Reaproveitar os valores atuais como um bloco de pele, corrigindo só os cinco pares slot×tema que RULE-pp-08 enumera — no claro `sobre-marca` (hoje `--color-primary-fg`), `fumaca` (hoje `--color-muted`) e `marca` (hoje `--color-primary`); no escuro `fumaca` e `marfim-2`. Nenhum outro slot mapeado muda de valor |
| CAP-pp-appearance-surface | `apps/panel/components/features/ThemeToggle.tsx` alterna o tema pelo `useTheme` do next-themes e vive na barra do topo via `apps/panel/components/features/UserMenu.tsx`; Configurações não tem nada de aparência | extend | Card Aparência em Configurações com pré-visualização, aplicar, cancelar e restaurar; o atalho de tema continua onde está |
| CAP-pp-preference-persistence | `apps/panel/lib/theme.ts` expõe `getTheme()` e `setThemeCookie()`, mas nenhum arquivo chama `setThemeCookie`; o `ThemeProvider` guarda a escolha em `localStorage` com `storageKey="aioson_theme"` e `enableSystem={false}`; `apps/panel/app/layout.tsx` lê o cookie e escreve `data-theme` no elemento raiz | extend | O servidor passa a gravar os dois cookies quando a pessoa escolhe, o layout raiz passa a ler pele e tema, e o valor herdado do `localStorage` é promovido a cookie uma vez |
| CAP-pp-contrast-floor | Nenhum teste do painel mede contraste: `apps/panel/tests/lib/catalog-states.test.ts` e os demais cobrem comportamento, e `apps/panel/vitest.config.ts` não tem nenhuma verificação de token | new | Piso de contraste como critério de aceitação, com verificação repetível sobre os blocos de pele |
| CAP-pp-voices-delivered | `apps/panel/tailwind.config.ts` declara `Inter` e `JetBrains Mono` como famílias, e nenhum arquivo de `apps/panel` usa `next/font`, `@font-face` ou link para host de fontes | new | Entrega real das faces por `next/font`, com pilha de fallback declarada e `preload` só nas faces da pele padrão |
| CAP-pp-composition-preserved | O painel tem três primitivos em `apps/panel/components/ui/` (`button`, `card`, `dialog`); o resto do markup usa utilitários diretamente, e restam duas cores literais de estilo em `apps/panel/components/features/DeployGateDialog.tsx:290` e `apps/panel/components/features/GitHubConnectButton.tsx:35` | extend | Nenhuma tela muda: o remapeamento preserva os nomes de classe. As duas literais de estilo passam a slot, com exceção nomeada para a cor de marca de terceiro |
| CAP-pp-nav-active-state | `apps/panel/components/features/Sidebar.tsx` renderiza `Link` sem `aria-current` e sem marca de seção; `apps/panel/components/features/AppLauncherTile.tsx` esconde o link de administrar com `opacity-0` até o `group-hover` | extend | A navegação marca a rota atual e o link de administrar fica sempre visível, com alvo maior no toque |
| CAP-pp-portal-skin | `apps/portal/app/globals.css` e `apps/portal/tailwind.config.ts` repetem os blocos e o mapa do painel com os mesmos valores; `apps/portal/lib/theme.ts` lê um cookie de mesmo nome; `apps/portal/app/page.tsx:29` e o layout do portal consomem de `PortalConfig` apenas `companyName` | extend | O portal recebe o mesmo contrato de slots com o bloco da pele Aioson fixo, sem `data-skin`, sem cookie de pele e sem seletor |

## MVP scope

A entrega é uma feature só, em duas fatias verticais. Cada fatia deixa o painel
inteiro funcionando pela entrada normal.

**Fatia 1 — o contrato e as duas peles que a migração exige.**

- Contrato de slots em `globals.css` e no mapa de utilitários do Tailwind.
- Pele Aioson, padrão do produto, nos dois temas.
- Pele Legado, nos dois temas, com as correções de contraste que RULE-pp-08
  enumera.
- Persistência de pele e tema em cookie gravado pelo servidor, lida no layout
  raiz, com a migração do valor herdado do `localStorage`.
- Card Aparência em Configurações, com as peles disponíveis, pré-visualização,
  aplicar, cancelar e restaurar padrão.
- Entrega das faces por `next/font`.
- Estado ativo da navegação e link de administrar sempre visível.
- Piso de contraste verificado nas combinações entregues.

**Fatia 2 — o resto do catálogo e o portal.**

- Grafite, Papel, Forja, Aurora, Cobalto e Solar, cada uma nos dois temas, com as
  faces que cada uma usa.
- O portal do cliente no contrato de slots com a pele Aioson fixa.

## Out of scope

- **Comportamento mobile do shell** (PROM-pp-15): quebra de linha da navegação,
  das abas e da barra do topo, alvos por largura de tela. Inclui explicitamente a
  barra do topo, cuja composição é anterior a esta feature e que a 360px não cabe
  na largura do viewport — o nome da pessoa, o seletor de idioma e os dois botões
  de ícone somam mais que a tela. Esta feature repinta esses controles e não
  recompõe a barra; AC-pp-28 mede o card Aparência e não a barra. Vai para o
  briefing visual do painel, com o mesmo dono de PROM-pp-15.
- **Widgets de decisão na home** (regra `management-home-widgets`, achado R1-D-25
  da auditoria). A regra é deslocada aqui por promessa explícita do dono
  (PROM-pp-06): pele não muda composição. A lacuna segue com dono no briefing
  visual do painel.
- **Editor de pele customizável** e qualquer forma de o cliente derivar a própria
  paleta (PROM-pp-13).
- **Retirar ou validar `PortalConfig.primaryColor`.** O campo é gravado por um
  input de cor sem validação e não é consumido por ninguém. Retirar a coluna é
  migração de banco e pertence à feature que decidir o destino de `apps/portal`.
- **Primitivos de componente novos.** Input, badge, tabela, select e checkbox
  continuam markup local por tela; esta feature remapeia os valores, não cria
  primitivo.
- **Acesso de MEMBER ao painel.** Quem alcança o painel é decisão aberta do canal
  Projetos (QA-PDC-03). Quem entra escolhe a própria pele, e nada aqui depende
  dessa decisão.
- **Reescrita do resto da `ui-spec`** além da seção de cor.

## User flows

**Trocar de pele.** O operador abre Configurações e vê o card Aparência com as
peles agrupadas em assinatura, clássicas e chamativas, cada uma com miniatura,
nome e tese. A barra de pré-visualização está visível desde a chegada, dizendo
que nada muda até ele aplicar, com Aplicar e Cancelar desabilitados. Ele toca
numa pele: o painel inteiro passa a exibi-la, a barra passa a nomear a pele em
pré-visualização, e Aplicar e Cancelar habilitam. Ao aplicar, a escolha é gravada
e uma confirmação diz que vale para ele, naquele navegador. Ao cancelar, o painel
volta à pele aplicada. Se ele sair da tela sem decidir, a pré-visualização é
descartada e a pele aplicada permanece.

**Voltar ao padrão.** Restaurar o padrão do produto devolve a pele Aioson no tema
tinta, grava a escolha e confirma.

**Alternar o tema.** O botão da barra do topo e o segmento em Aparência fazem a
mesma coisa e ficam em sincronia. A escolha de tema vale em qualquer pele.

**Primeira visita.** Sem cookie, o painel abre na pele Aioson em tinta, já no
primeiro render do servidor. Quem já usava o painel e tinha o tema guardado no
navegador mantém esse tema, que é promovido a cookie sem pedir nova escolha.

**Enquanto grava e quando não pode.** Aplicar uma pele é uma escrita no
servidor: enquanto ela está em curso o controle mostra que a ação está andando e
não aceita um segundo envio. Quem não tem sessão válida não alcança a tela de
Aparência, que fica atrás do mesmo gate das demais rotas autenticadas do painel.

**Falhas visíveis.** Um cookie que nomeia uma pele que não existe mais cai no
padrão do produto sem erro visível. Uma face de fonte que não chega cai na pilha
de fallback declarada, preservando hierarquia e escala. Aplicar uma pele quando a
gravação falha mantém a pele anterior e informa que a escolha não foi salva.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-pp-01 | Uma pele altera paleta, vozes, raios, sombra e chrome do navegador. Nunca altera tela, ação, estado ou composição | invariant | feature-wide | PROM-pp-06, protótipo aprovado |
| RULE-pp-02 | Anel de foco, `accent-color` e qualquer marcador fino de até dois pixels usam o slot `--foco`, nunca o slot da marca | rule | CAP-pp-contrast-floor, CAP-pp-slot-contract | Medição da exploração: uma marca clara reprova como marcador fino e passa como preenchimento |
| RULE-pp-03 | Nenhum slot existe em um tema só: toda pele declara os valores de claro e de escuro | invariant | CAP-pp-skin-catalog | Preservação exigida pelo pacote promovido |
| RULE-pp-04 | Na pele Aioson o ouro fica reservado à marca, à ação primária e ao gate; nenhum produto o toma para si | rule | CAP-pp-skin-aioson | PROM-pp-10 e o Design-DNA |
| RULE-pp-05 | O padrão declarado de uma pele é o tema em que ela abre enquanto a pessoa não escolheu tema. Depois da primeira escolha, o tema da pessoa vale em qualquer pele | rule | CAP-pp-preference-persistence | Decisão F1 do dono |
| RULE-pp-06 | A pele escolhida pelo operador nunca atravessa para o portal do cliente | invariant | CAP-pp-portal-skin | Decisão F13 do dono: o portal é a marca, não a preferência de quem opera |
| RULE-pp-07 | Nenhuma cor literal de estilo sobrevive fora dos blocos de pele. Cores de marca de terceiros ficam numa lista de exceção nomeada, e valores de cor que são dado não contam | rule | CAP-pp-composition-preserved | Decisão F12 do dono |
| RULE-pp-08 | A pele Legado mantém os valores atuais em cada slot que mapeia, com exatamente cinco correções de contraste, contadas em pares slot×tema — claro: `sobre-marca`, `fumaca`, `marca`; escuro: `fumaca`, `marfim-2` | rule | CAP-pp-skin-legacy | Decisão F9 do dono, emendada: o piso de contraste (AC-pp-06/07) prevalece sobre F9 neste ponto (AC-pp-10). A própria F9 registra que a Legado seria mais do que duas correções, por viver no contrato de slots |
| RULE-pp-09 | Os cookies de pele e de tema do painel não recebem `domain` compartilhado, ao contrário dos cookies de sessão e de locale | invariant | CAP-pp-preference-persistence, CAP-pp-portal-skin | `apps/portal/lib/theme.ts` lê um cookie de mesmo nome, `aioson_theme`, e não conhece as peles: com `domain` compartilhado a escolha do operador atravessaria para o portal do cliente e violaria RULE-pp-06 |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-pp-01 | Não há cookie de pele nem de tema | O painel abre na pele Aioson em tinta, já no primeiro render do servidor | AC-pp-13, AC-pp-16 |
| BR-pp-02 | O cookie nomeia uma pele que não existe | O painel abre no padrão do produto, sem erro visível e sem tela quebrada | AC-pp-15 |
| BR-pp-03 | Não há cookie de tema, mas o navegador tem o valor guardado pelo next-themes | Esse tema é honrado uma vez e promovido a cookie, sem pedir nova escolha | AC-pp-14 |
| BR-pp-04 | Há uma pele em pré-visualização e a pessoa aplica | A pele vira a aplicada, é gravada e sobrevive ao recarregar | AC-pp-19 |
| BR-pp-05 | Há uma pele em pré-visualização e a pessoa cancela ou sai da tela | A pele aplicada permanece e nada é gravado | AC-pp-20 |
| BR-pp-06 | A pessoa troca de pele sem ter escolhido tema | A pele abre no tema declarado dela | AC-pp-16 |
| BR-pp-07 | A pessoa já escolheu um tema e troca de pele | O tema escolhido continua valendo | AC-pp-16 |
| BR-pp-08 | A gravação da preferência falha | A pele anterior permanece e a pessoa é informada de que a escolha não foi salva | AC-pp-21 |
| BR-pp-09 | A mesma pessoa tem duas abas do painel abertas e aplica peles diferentes | Vale a última gravação; a outra aba passa a mostrar a pele gravada na navegação seguinte, sem estado inconsistente no servidor | AC-pp-19 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pp-01 | CAP-pp-slot-contract | Uma varredura de `apps/panel/app` e `apps/panel/components` não encontra nenhuma cor literal de estilo fora dos blocos de pele. A lista nomeada de exceções tem hoje um único item, o preto de marca do GitHub em `apps/panel/components/features/GitHubConnectButton.tsx`, e o literal do botão do gate em `apps/panel/components/features/DeployGateDialog.tsx` deixa de existir. Cumpre RULE-pp-07 | teste focado que varre os arquivos e falha em literal fora da lista |
| AC-pp-02 | CAP-pp-skin-aioson | Numa instalação sem preferência gravada, a primeira abertura do painel mostra a pele Aioson no tema tinta | teste focado no layout raiz + smoke visual pela entrada normal |
| AC-pp-03 | CAP-pp-skin-aioson | Na pele Aioson, o slot da marca aparece na identidade, na ação primária e no gate de produção, e em nenhum outro papel de cor. Cumpre RULE-pp-04 | inspeção visual por rota + revisão dos usos do utilitário `primary` |
| AC-pp-04 | CAP-pp-skin-catalog | O operador encontra oito peles nomeadas em Configurações, entre elas Grafite, Papel e Legado como clássicas e Forja, Aurora, Cobalto e Solar como chamativas, e cada uma pode ser exibida em claro e em escuro | teste focado sobre a lista de peles + smoke visual em cada combinação |
| AC-pp-05 | CAP-pp-skin-catalog | Nenhum slot fica sem valor em nenhuma combinação de pele e tema entregue. Cumpre RULE-pp-03 | teste focado que percorre os blocos de pele e falha em slot faltando |
| AC-pp-06 | CAP-pp-contrast-floor | Em toda combinação de pele e tema entregue, todo par de texto sobre fundo e texto sobre card mede no mínimo 4,5:1, com a mesma fórmula que o protótipo aplica em `tokens.medir-contraste` | teste focado que lê os blocos de pele e calcula o contraste, falhando abaixo do piso |
| AC-pp-07 | CAP-pp-contrast-floor | Em toda combinação entregue, o anel de foco mede no mínimo 3:1 sobre a superfície, e nenhum marcador fino usa o slot da marca. Cumpre RULE-pp-02 | mesmo teste focado + inspeção do foco visível por teclado |
| AC-pp-08 | CAP-pp-composition-preserved | Trocar de pele não altera a quantidade nem a ordem de telas, ações e estados de nenhuma rota do painel. As ações herdadas do canal Projetos continuam disparando o mesmo resultado em qualquer pele: `deploy.trocar-ambiente`, `deploy.publicar-em-teste`, `deploy.abrir-gate-de-producao`, `deploy.confirmar-backup`, `deploy.publicar-em-producao` e `app.desinstalar-com-confirmacao`. Cumpre RULE-pp-01 | smoke visual comparando as mesmas rotas em duas peles |
| AC-pp-09 | CAP-pp-composition-preserved | Os seis estados de ciclo de vida de um app e a semântica de terminal continuam visualmente distinguíveis em todas as peles, nos dois temas | smoke visual da lista de apps e do detalhe em cada combinação |
| AC-pp-10 | CAP-pp-skin-legacy | Na pele Legado, cada slot mapeado tem o mesmo valor do `globals.css` anterior à migração. Nenhum slot muda de valor além dos **cinco pares slot×tema** enumerados — claro: `sobre-marca`, `fumaca`, `marca`; escuro: `fumaca`, `marfim-2`. Três deles são os que F9 já nomeava (`sobre-marca` no claro e `fumaca` nos dois temas); os outros dois decorrem do piso de contraste (AC-pp-06/07), que é vinculante e **prevalece** sobre F9 neste ponto — `marca` no claro, porque o verde que preenche legivelmente não escreve legivelmente, e `marfim-2` no escuro, em cascata da própria correção da `fumaca`. A reversibilidade segue medível por diff de tokens: o teste focado afirma igualdade exata contra essa lista e falha em qualquer divergência não enumerada. Cumpre RULE-pp-08 | teste focado que compara os valores da pele Legado com os valores registrados |
| AC-pp-11 | CAP-pp-voices-delivered | Numa carga do painel, as faces declaradas pela pele em uso chegam ao navegador e são as efetivamente aplicadas ao texto | smoke visual com inspeção das fontes carregadas na rota de entrada |
| AC-pp-12 | CAP-pp-voices-delivered | Uma pele que não está em uso não faz o navegador baixar as faces exclusivas dela na primeira carga | inspeção de rede na primeira carga da pele padrão |
| AC-pp-13 | CAP-pp-preference-persistence | Com JavaScript desligado, o HTML entregue pelo servidor já carrega a pele e o tema da preferência gravada, e a página não troca de aparência depois da hidratação | smoke visual com JavaScript desligado + inspeção do HTML do servidor |
| AC-pp-14 | CAP-pp-preference-persistence | Quem já usava o painel com um tema guardado pelo navegador continua nesse tema depois da migração, sem precisar escolher de novo | teste focado na promoção do valor herdado + smoke visual com o valor pré-existente |
| AC-pp-15 | CAP-pp-preference-persistence | Um cookie que nomeia uma pele inexistente resulta no padrão do produto, sem erro visível e sem tela sem estilo | teste focado na leitura do cookie |
| AC-pp-16 | CAP-pp-preference-persistence | Enquanto a pessoa não escolher um tema, cada pele abre no tema declarado dela; depois da primeira escolha, o tema escolhido vale em qualquer pele, seja pelo segmento de Aparência (`aparencia.alternar-tema`) ou pelo atalho da barra do topo (`topbar.alternar-tema`). Cumpre RULE-pp-05 | teste focado na resolução de tema + smoke visual trocando de pele |
| AC-pp-17 | CAP-pp-nav-active-state | A seção atual da navegação é anunciada como atual e tem marca visível (`navegacao.estado-ativo`), e o link de administrar de cada app fica visível sem depender do ponteiro, com alvo de 44px no toque (`app.abrir-administracao`) | teste focado na navegação + inspeção de acessibilidade |
| AC-pp-18 | CAP-pp-appearance-surface | Em Configurações › Aparência, tocar numa pele exibe o painel inteiro nela sem gravar nada, e a tela deixa explícito que a escolha ainda não foi aplicada (`aparencia.previsualizar-pele`) | teste focado que confirma nenhuma gravação na pré-visualização + smoke visual pela entrada normal |
| AC-pp-19 | CAP-pp-appearance-surface | Aplicar a pele em pré-visualização grava a escolha, e recarregar a página mantém a pele aplicada (`aparencia.aplicar-pele`) | teste focado na gravação + smoke visual com recarga |
| AC-pp-20 | CAP-pp-appearance-surface | Cancelar a pré-visualização, ou sair da tela sem aplicar, devolve a pele aplicada e não grava nada (`aparencia.cancelar-previsualizacao`) | teste focado nos dois caminhos de descarte + smoke visual pela entrada normal |
| AC-pp-21 | CAP-pp-appearance-surface | Restaurar o padrão do produto devolve a pele Aioson no tema tinta e grava a escolha; uma falha de gravação mantém a pele anterior e informa que a escolha não foi salva (`aparencia.restaurar-padrao`) | teste focado no caminho de erro + smoke visual |
| AC-pp-22 | CAP-pp-appearance-surface | Os rótulos e as teses do seletor de pele existem em pt-BR e en, e nenhum texto novo desta feature fica fora do i18n | teste focado sobre os bundles de mensagens |
| AC-pp-23 | CAP-pp-portal-skin | O portal do cliente renderiza com os slots da pele Aioson, e trocar a pele no painel não altera a aparência do portal. Cumpre RULE-pp-06 | smoke visual no portal antes e depois de trocar a pele no painel |
| AC-pp-24 | CAP-pp-composition-preserved | Sob movimento reduzido, nenhum dispositivo de pele anima, e todo estado que hoje é comunicado por animação continua legível parado. Cumpre RULE-pp-01 | inspeção visual com movimento reduzido ativo |
| AC-pp-25 | CAP-pp-appearance-surface | Enquanto a gravação da preferência está em andamento, o controle mostra que a ação está em curso e não aceita um segundo envio | teste focado no estado em curso + smoke visual pela entrada normal |
| AC-pp-26 | CAP-pp-appearance-surface | Quem não tem sessão válida não alcança a tela de Aparência: a rota devolve o login, como as demais rotas do grupo autenticado | teste focado no gate de sessão + smoke visual sem sessão |
| AC-pp-27 | CAP-pp-composition-preserved | Os estados em curso, vazios e de erro que o painel já renderiza continuam visíveis e distinguíveis em todas as peles nos dois temas: a publicação em andamento, a lista de apps sem nenhum app instalado (`apps/panel/app/(panel)/apps/page.tsx`, ramo `apps.length === 0`), o canal em dia, a falha de deploy e o login bloqueado. Cumpre RULE-pp-01 | smoke visual das rotas de estado em cada combinação |
| AC-pp-28 | CAP-pp-appearance-surface | Num viewport de 360px, o **card** Aparência cabe na largura disponível — o `scrollWidth` do card não excede a largura do viewport — e todo controle dele mede ao menos 44px no toque. A composição da barra do topo fica fora deste critério pela decisão F7 (`CAP-pp-mobile-shell` = `deferred`) e está nomeada em Out of scope, com dono | smoke visual em viewport de 360px medindo o card |
| AC-pp-29 | CAP-pp-preference-persistence | O cookie de pele e o de tema são gravados sem `domain` compartilhado, e trocar a pele no painel não altera nenhum cookie lido pelo portal. Cumpre RULE-pp-09 | teste focado nos atributos do cookie |

## Prototype contract

- status: current
- feature: painel-peles
- prototype: .aioson/briefings/painel-peles/prototype.html
- manifest: .aioson/briefings/painel-peles/prototype-manifest.md
- identity: .aioson/context/identity.md

O manifesto foi congelado como `status: approved` por `briefing:approve` em
2026-09-03. Nenhuma referência histórica de outra feature foi promovida.

**Estados materiais que o protótipo renderiza e que esta feature preserva em toda
pele:** `loading` na publicação em andamento, `empty` na instalação sem nenhum
app e no canal em dia, `error` na falha de deploy e no login indisponível, e
`permission-denied` no login bloqueado por tentativas, que no painel real é a
rota autenticada devolvendo o login sem sessão válida. Nenhum desses estados é
alterado pela troca de pele, e AC-pp-27 os verifica em cada combinação.

O protótipo é evidência vinculante para layout, estados visíveis e interações
desta feature. É vinculante em particular:

- a tela Configurações › Aparência, com a barra de pré-visualização presente em
  repouso, a grade agrupada em assinatura, clássicas e chamativas, e as ações
  aplicar, cancelar e restaurar o padrão do produto;
- as miniaturas de pele, que mostram fundo, superfície, texto e marca reais da
  pele que representam;
- o atalho de tema na barra do topo, em sincronia com o segmento de Aparência;
- o estado ativo da navegação e o link de administrar sempre visível;
- os oito blocos de pele com os valores medidos, e o slot `--foco` separado do
  slot da marca.

A interação `guia.abrir-e-fechar` é a única do manifesto que pertence ao
protótipo e não ao produto: é o guia de primeira abertura que a forja de
protótipo exige para o dono validar a feature, e esta entrega não cria nenhum
tour equivalente no painel.

Não é vinculante e não prova nada sobre: integração, persistência de servidor,
primeiro render sem piscada, e qualquer comportamento de rede. O protótipo grava
a preferência em `localStorage` porque não tem servidor; em produção isso é
cookie, e é o que AC-pp-13 mede no painel real.

**Desvios aprovados em relação ao protótipo:** nenhum. As rotas do protótipo que
não existem no produto (`#tokens`, os estados de mock e os avisos de "não faz
parte deste protótipo") são bancada de demonstração e não entram no escopo.

## Visual identity

- `identity: .aioson/context/identity.md`
- `identity_status: project`

O registro persiste o Design-DNA v1 Tinta & Ouro na calibração medida pela pele
Aioson. Ele constrange desta feature: os papéis de slot e seus valores nos dois
temas, as três vozes e o assunto de cada uma, a escada de raios, a estratégia
única de profundidade por borda, a duração e o comportamento de movimento, e os
três dispositivos de assinatura. Não constrange composição, que continua com o
protótipo.

`project.context.md` já passou a `design_skill: interface-design` nesta feature, e
a linha do gate de UX já foi reescrita para a pele Aioson em tinta. A seção de cor
de `ui-spec-aioson-play-online.md` também já foi reescrita e registra a troca de
autoridade em lugar de "cool slate, sem cores quentes".

Continua apontando para o sistema aposentado o **resto** da `ui-spec`, fora da
seção de cor: ela ainda declara claro como padrão do painel em pelo menos quatro
lugares (`ui-spec-aioson-play-online.md:43`, `:127`, `:646`, `:661`), o que
contradiz a decisão F1 e o produto entregue. Essa reescrita está fora do escopo
desta feature pela linha correspondente em Out of scope, e é a última pendência de
registro desta migração: precisa de dono no plano, não aqui.

## Success metrics

- Zero par de texto abaixo de 4,5:1 e zero anel de foco abaixo de 3:1 em todas as
  combinações de pele e tema entregues, medido por verificação repetível.
- Zero troca de aparência depois da hidratação na rota de entrada, com a
  preferência gravada.
- As faces declaradas pela pele em uso chegam ao navegador em 100% das cargas com
  rede disponível.
- Zero cor literal de estilo fora dos blocos de pele, além da lista nomeada de
  exceções de marca de terceiros.
- Nenhuma regressão de tela, ação ou estado entre a pele Legado e o painel
  anterior à migração.

## Open questions

| Questão | Dono | Bloqueante |
|---|---|---|
| Medir hover e pares com transparência nas dezesseis combinações, que a exploração não mediu | @refiner, na evolução do protótipo, ou @qa na entrega | não |
| Momento de entrada em relação ao canal Projetos: depois do fechamento da fase 4, ou em branch sincronizada se o canal ficar parado por mais de uma iteração nas decisões QA-PDC-02 e QA-PDC-03 | @planner ou @pm | não |
| Forma da verificação repetível de contraste: teste que lê os blocos de pele, ou verificação por rota no runtime | @planner | não |
| Orçamento de `preload` por pele, medido por rede | @planner | não |

Nenhuma questão de produto ficou aberta. As quinze decisões da rodada 2 de
refinamento estão aplicadas e são autoridade vinculante.
