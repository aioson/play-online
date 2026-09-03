---
slug: painel-peles
created_at: 2026-09-03
updated_at: 2026-09-03
source_plans: ["plans/painel-peles/visual-exploration.md"]
---

# Briefing — Peles do painel Play Online

> Rascunho. A exploração visual promovida é evidência de direção, não escopo aprovado. Aprovação só por `aioson briefing:approve . --slug=painel-peles`, depois da auditoria do @refiner.

## Context

**O produto e a superfície.** O painel do Play Online (`apps/panel`, Next.js 15 App Router, Tailwind 4 em modo de configuração v3, next-themes, next-intl) é a superfície que o dono de uma VPS opera todo dia para instalar apps do Catálogo, conectar um Repositório e, com o canal Projetos, publicar o que o desenvolvedor entregou pelo Play desktop. Register de operação: o eixo premium é familiaridade, densidade e precisão, não vitrine.

**A autoridade visual declarada pelo dono.** Em 2026-09-03 o dono fixou por escrito o design system do ecossistema: o Design-DNA Tinta & Ouro, variant-d da exploração `aioson-ecosystem-identity` no repositório aioson-com (tinta `#0B0A08`, porcelana `#F1EDE3`, ouro para marca, ação primária e gate, cobre como metal do produto Play, patina como verde vivo, três vozes: sans de estrutura, serif itálico de intenção humana, mono de máquina). O site aioson.com já migrou para ele.

**O que o projeto ainda declara.** Três registros do próprio projeto apontam para o sistema anterior, e disso nasce a necessidade de um sistema de peles em vez de uma repintura:

- `.aioson/context/project.context.md:11` prende `design_skill: "aioson-play-os-ui"` (navy + verde), e a linha 64 registra o gate de UX aprovado como "light mode default + dark toggle".
- `.aioson/context/ui-spec-aioson-play-online.md:79-80,102` fixa "cool slate ... sem cores quentes" e claro por padrão, com a justificativa de que donos B2B preferem claro em produtividade.
- `.aioson/context/identity.md`, seção "O que este sistema recusa", item 1: "Trocar o acento por superfície. O verde é do produto."
- O protótipo aprovado da feature ativa `project-deploy-channel` está ligado a esse mesmo skill e a essa mesma identidade (`.aioson/briefings/project-deploy-channel/prototype-manifest.md:5-6`), e o card Deploy está sendo implementado agora sobre os tokens antigos.

**A exploração selecionada.** A exploração `.aioson/explorations/play-online-skins/` (run `variant-a`, host claude, modelo `claude-fable-5-1`, política de contexto isolada) construiu um protótipo auto-contido com oito peles sobre um único contrato de slots, mediu as dezesseis combinações pele × tema por navegador e fechou `verify:artifact --kind=visual --runtime` em `pass`. O dono selecionou a variant-a em conversa ("gostei da opção variant-a escolhi ela") e a promoção preparou o pacote `plans/painel-peles/visual-exploration.md`. Nesta sessão os três fingerprints do pacote foram recalculados e conferem: protótipo `004a77e9…`, relatório `15bb626a…`, tarefa `2e030a49…`.

**O estado atual do tema, observado no código.** `apps/panel/lib/theme.ts` lê o cookie `aioson_theme` (padrão `light`) e `app/layout.tsx` põe `data-theme` no `` antes da hidratação, como o contrato D3-5 do architect pede. O `ThemeProvider` usa next-themes com `storageKey="aioson_theme"` em `localStorage` e `enableSystem={false}`; o `ThemeToggle` chama só `setTheme`. A função `setThemeCookie` existe e não tem nenhum chamador (grep nesta sessão), então o servidor nunca vê a escolha: todo render de servidor sai claro e o cliente troca depois. `tailwind.config.ts` mapeia utilitários para `--color-*`; `globals.css` tem dois blocos (`:root,[data-theme='light']` e `[data-theme='dark']`); as fontes Inter e JetBrains Mono estão declaradas e nunca são carregadas (nenhum `next/font`, `@font-face` ou link).

**Dívida visual medida pela auditoria de 2026-09-03** (`researchs/play-online-gap-audit-2026/files/r1-play-online.md`, seção D): cinzas azulados (R1-D-1), verde como acento (R1-D-2), cyan como info (R1-D-3), polaridade invertida em relação ao DNA (R1-D-4), `--color-muted` a 2,3:1 em 131 usos de 38 arquivos (R1-D-6), botão primário a 2,28:1 (R1-D-8), fontes nunca carregadas (R1-D-10), duas vozes em vez de três (R1-D-11), sem chrome tematizado (R1-D-17), três primitivos de componente (R1-D-19), sem comportamento mobile (R1-D-21), sem estado ativo de navegação (R1-D-22), tema escuro que não sobrevive ao SSR (R1-D-24), home sem widgets de decisão (R1-D-25).

**O portal do cliente usa uma cópia do mesmo sistema.** `apps/portal` é um app separado, mas não tem sistema visual próprio: `apps/portal/app/globals.css` repete os blocos de token do painel com os mesmos valores (o diff é só os comentários e o bloco de movimento reduzido, que o portal não tem), `apps/portal/tailwind.config.ts` é o mesmo mapa de utilitários, e `apps/portal/lib/theme.ts` lê um cookie de mesmo nome, `aioson_theme`. `PortalConfig.primaryColor` (`apps/core/prisma/schema.prisma:1014`, padrão `#22c55e`, gravado por `` sem validação em `settings/page.tsx:124-133` e `portal-actions.ts:8-19`) não pinta nada: o portal lê a configuração só para `companyName` (`app/(portal)/layout.tsx:28`, `app/page.tsx:29`). Quem pinta o portal é a cópia dos tokens navy e verde. Decisão do dono na rodada de refinamento: o portal recebe o mesmo contrato de slots com a pele Aioson fixa, sem seletor e sem cookie de pele, para o cliente final não continuar vendo o sistema aposentado e para a pele do operador não atravessar. O campo `primaryColor` não é retirado aqui; validar o hex e retirar a coluna pertencem à feature que decidir o destino de `apps/portal`.

## Problem

O dono quer que o painel pareça premium desde a primeira abertura, na identidade que ele acabou de fixar para todo o ecossistema, e quer poder trocar de pele: uma com a assinatura Aioson, outras clássicas, outras com cores diferentes e chamativas. Hoje ele não consegue nenhuma das duas coisas.

O painel tem uma paleta fixa herdada de um skill que contradiz o DNA em três eixos (matiz, calor e polaridade), com reprovações de contraste medidas justamente nos elementos mais usados: a ação primária de toda tela mede 2,28:1 e o texto de metadados mede 2,3:1 em 131 lugares. As fontes declaradas nunca chegam ao navegador. O tema escuro pisca claro em todo render de servidor porque o cookie nunca é gravado. Uma repintura por cima disso seria um terceiro sistema de cor (depois do skill e da cor do portal), não sobreviveria à próxima feature (o card Deploy nasce hoje sobre os tokens antigos) e não seria reversível.

A dor concreta, por pessoa:

- **Dono da instalação:** opera todo dia numa superfície que não é a marca dele, com controles que ele mal enxerga no claro, e não tem como escolher outra aparência.
- **Desenvolvedor contratado (MEMBER):** entra num painel que não parece o mesmo produto que o Play desktop e o aioson.com acabaram de adotar.
- **Agentes do projeto:** três registros de identidade discordam entre si (`project.context.md`, `identity.md`, `ui-spec`) contra a declaração do dono, então cada feature nova é construída contra a autoridade errada.

O que falsificaria este enquadramento: se o painel já expusesse um contrato de slots com contraste medido nos dois temas e tema estável no SSR, este briefing se reduziria a adicionar blocos de CSS por pele.

## Proposed solution

Direção selecionada na exploração, registrada aqui como evidência para o @refiner e o @product; nada abaixo está aprovado.

### 1. Um contrato de slots, trocável em runtime

O painel deixa de referenciar cores e passa a referenciar slots. Uma pele é um bloco `:root[data-skin="…"]` mais o bloco do tema oposto; `data-skin` e `data-theme` vivem no `` e saem certos do servidor. Slots do protótipo: `--tinta`, `--tinta-2`, `--superficie`, `--superficie-2`, `--solido`, `--marfim`, `--marfim-2`, `--fumaca`, `--linha`, `--linha-2`, `--marca`, `--sobre-marca`, `--produto`, `--vivo`, `--aviso`, `--perigo`, `--sobre-perigo`, `--neutro`, `--foco`, `--sombra`, três raios (`--r-sm`, `--r-md`, `--r-lg`) e quatro vozes (`--voz-estrutura`, `--voz-titulo`, `--voz-humana`, `--voz-maquina`). Na pele Aioson os nomes do DNA (`--ouro`, `--cobre`, `--patina`, `--prata`) existem como aliases sobre os mesmos slots.

Regra de contrato nascida da medição: anel de foco, `accent-color` e qualquer marcador fino usam `--foco`, nunca `--marca`, porque uma marca clara (o amarelo da Solar sobre porcelana) serve como preenchimento com texto escuro e reprova como marcador de dois pixels. Foi a única falha em 208 medições e a regra vale para qualquer pele futura.

### 2. As oito peles da variant-a

| Pele | Grupo | Padrão da pele | Tese | Onde diverge do DNA |
|---|---|---|---|---|
| Aioson | assinatura | tinta | O DNA sem mexer na composição: tinta quente, porcelana, ouro como batuta, cobre como metal do Play | Duas calibrações medidas (fumaça porcelana `#6F6555`, perigo tinta `#F07070`); aviso em cobre |
| Grafite | clássica | escuro | Grafite neutro, um acento de aço | Azul-aço e cinzas neutros, contra "nenhum azul estrutural" |
| Papel | clássica | claro | Papel e tinta de caneta, títulos em Fraunces, marca azul-nanquim | Marca azul; serif em títulos |
| Legado | clássica | escuro | O painel de hoje, navy + verde, com o contraste corrigido | É o sistema pré-DNA inteiro; existe para a migração ser reversível. Padrão declarado invertido para escuro na rodada de refinamento, acompanhando a polaridade do produto; os valores de cor não mudam |
| Forja | ousada | escuro | Sangue de boi e brasa, laranja incandescente como marca | Paleta de fogo, vizinha do território que o DNA manda evitar |
| Aurora | ousada | escuro | Petróleo profundo, magenta e verde-água | Cores da família proibida pelo DNA; fundo azul-petróleo |
| Cobalto | ousada | escuro | Cobalto saturado com coral, pílulas em vez de cantos | Fundo azul; coral como marca |
| Solar | ousada | claro | Luz do meio-dia, marca amarela com texto escuro | Amarelo como marca; marca só como preenchimento (ver `--foco`) |

O padrão da pele é o tema em que ela abre enquanto ninguém escolheu tema; depois da primeira escolha, o tema da pessoa vale em qualquer pele. Todas têm claro e escuro; nenhuma adiciona ou remove tela, ação ou estado; cada uma tem no máximo um dispositivo visual próprio e todos param sob `prefers-reduced-motion`. Contraste mínimo medido por combinação: entre 4,62:1 (Papel claro) e 6,22:1 (Aurora escuro) para texto; botão primário entre 4,93:1 e 11,43:1; foco 4,89:1 na pior combinação (Solar claro). Tabela completa em `runs/variant-a/report.md`, seção "Contraste medido".

### 3. O que é pele e o que não é

Separação exigida pelo pacote promovido:

- **Só visual (é pele):** paleta, vozes e faces de fonte, raios, sombra, chrome do navegador (`::selection`, `caret-color`, `scrollbar-color`, `:focus-visible`, `accent-color`) e o dispositivo de cada pele.
- **Interação que o protótipo carrega e não é pele:** estado ativo da navegação (`aria-current` com barra no metal do produto), link de administrar do tile sempre visível com alvo de 44px no toque, navegação e abas quebrando linha no mobile, ficha da pele escondida abaixo de 640px, alvos de 44px por largura de tela. Decisão do dono: o estado ativo da navegação e o link de administrar entram nesta feature; a quebra de linha no mobile, a ficha escondida abaixo de 640px e os alvos por largura vão para o briefing visual do painel.
- **Escopo de produto, decidido na rodada de refinamento:** a pele é escolhida num card Aparência em Configurações, com o atalho de tema seguindo na topbar; a preferência é por pessoa, em cookie, sem dado novo no banco; o tema padrão do produto é tinta; o portal do cliente recebe a pele Aioson fixa. Quem alcança o painel continua sendo decisão do canal Projetos, não desta feature.

### 4. Mapeamento para produção, conforme o relatório da run

- `apps/panel/app/globals.css` troca os dois blocos de tema por blocos `:root[data-skin]` com os dois temas cada.
- `apps/panel/tailwind.config.ts` remapeia os nomes de utilitário para os slots, preservando os nomes de classe (`primary` → `--marca`, `primary-fg` → `--sobre-marca`, `success` e `app-running` → `--vivo`, `warning` e `install-pending` → `--aviso`, `danger` → `--perigo`, `muted` e `label` → `--fumaca`, `app-idle` → `--neutro`, `bridge-*` e `sidecar-active` → `--produto` ou `--vivo`, `info` → `--produto`). A migração vira majoritariamente troca de valores, não de classes.
- `data-skin` gravado em cookie ao lado de `aioson_theme`, com o server action que hoje não tem chamador passando a ser chamado pelo toggle e pelo seletor de pele; o `RootLayout` lê os dois cookies.
- Fontes por `next/font`: Inter e JetBrains Mono para a Aioson, mais a serif da voz humana (Georgia do sistema no protótipo); Fraunces, Manrope, IBM Plex Sans e IBM Plex Mono entram junto com as peles que as usam. `preload` verdadeiro só nas faces da pele padrão e falso nas demais, para que uma pele inativa custe bytes de CSS e não de fonte.
- Portal do cliente: `apps/portal/app/globals.css` e `apps/portal/tailwind.config.ts` recebem o mesmo contrato de slots com o bloco da pele Aioson fixo, sem `data-skin`, sem cookie de pele e sem seletor.
- Pele Legado: os valores atuais de `globals.css` com duas correções (`--sobre-marca` escuro no claro, 2,28:1 → 5,74:1; fumaça de 2,3:1 para 5,28:1).
- Superfície de escolha: um card Aparência em Configurações, com pré-visualização das oito peles e do tema, aplicar e redefinir, e rótulos em `pt-BR` e `en`; o atalho de tema continua na topbar.

### 5. Critérios observáveis candidatos

Constrangimentos que precisam virar linhas de aceitação no PRD, não prosa (nó `sq-003` do brain). Sem identificadores formais; o @product os numera.

- Toda combinação pele × tema entregue mede, por navegador, no mínimo 4,5:1 em todo par texto/fundo e texto/card dos slots, e 3:1 em `--foco` sobre `--superficie`.
- O primeiro render do servidor já carrega `data-skin` e `data-theme` corretos; sem JavaScript a página sai na pele e no tema escolhidos, sem troca após a hidratação.
- As faces das vozes chegam ao navegador (`next/font`), com pilhas de fallback declaradas; o verificador de runtime não registra fonte não entregue.
- Sob `prefers-reduced-motion: reduce`, nenhum dispositivo de pele anima.
- Trocar de pele não altera nenhuma tela, ação ou estado; o card Deploy do canal Projetos mantém seus quatro estados em todas as peles.
- Os seis estados de ciclo de vida do app e a semântica de terminal permanecem distinguíveis em todas as peles nos dois temas.
- A pele Legado mantém, em cada slot que ela mapeia, os mesmos valores do `globals.css` atual, com exatamente duas correções de contraste (`--sobre-marca` escuro no claro; fumaça a 5,28:1); nenhum outro slot muda de valor, o que se mede por diff de tokens. As obrigações que valem para toda pele (faces entregues, chrome tematizado, `--foco`, as vozes) valem para ela também: "reproduz o painel atual" é sobre os valores de cor, não sobre o que o painel deixa de entregar hoje.
- Alvos de toque de controles de pele e tema medem 44px; o seletor de pele é operável por teclado, com foco visível em `--foco`.
- Toda tela do painel responde à troca de pele: nenhuma cor literal de estilo sobrevive fora dos blocos de pele, incluindo o markup local das telas sem primitivo. Medição desta rodada: restam duas, `text-[rgb(17_24_39)]` no botão do gate (`DeployGateDialog.tsx:290`, R1-D-26), que passa a `--sobre-perigo`, e `bg-[#24292f]` no botão do GitHub (`GitHubConnectButton.tsx:35`), que entra numa lista nomeada de exceções de marca de terceiros. Valores de cor que são dado, como o padrão da cor do portal em `settings/page.tsx:130,133`, não contam.
- Nomes de pele são substantivos próprios sem tradução; teses e rótulos do seletor existem em `pt-BR` e `en`.

### Alternatives considered

O dono fixou a direção visual (variant-a), mas a forma de entrega ainda tem três formatos materialmente diferentes, comparados em `solution-options.md`: A, contrato mais as oito peles com seleção pelo operador (recomendada); B, contrato mais Aioson e Legado primeiro, as outras seis atrás de sinalizador; C, contrato mais peles mais editor de pele que absorve a cor do portal (adiada). Decisão do dono na rodada de refinamento: opção A. As oito peles seguem como promessas obrigatórias e são entregues em duas fatias verticais: contrato de slots, Aioson e Legado na primeira; Grafite, Papel, Forja, Aurora, Cobalto e Solar na segunda. Nenhuma promessa é rebaixada e a opção C segue adiada.

## Themes

1. **Contrato de slots e migração dos tokens.** Definir os slots, os aliases do DNA e a tabela de remapeamento do Tailwind; migrar `globals.css` e o mapa de cores sem renomear classes; substituir literais introduzidos pelas features recentes (`text-[rgb(17_24_39)]` no botão do gate, R1-D-26). Dono técnico: @architect e @dev.
2. **As peles e suas calibrações.** Oito blocos de CSS com claro e escuro, cada um com o padrão declarado e a divergência do DNA registrada; Legado como reversibilidade; `--foco` como regra. Fonte: relatório da run.
3. **Persistência e SSR.** Cookies `aioson_theme` e o novo de pele gravados pelo servidor; leitura no `RootLayout`; política de quem escolhe (instalação ou pessoa) e de MEMBER. Corrige R1-D-24 no caminho.
4. **Tipografia entregue.** `next/font` com as três vozes; orçamento de peso por pele; Georgia do sistema como serif no mínimo. Fecha R1-D-10 e R1-D-11.
5. **Chrome e dispositivos.** Seleção, cursor, barra de rolagem, anel de foco e `accent-color` tematizados por pele; um dispositivo por pele; tudo estático sob movimento reduzido. Fecha R1-D-17.
6. **Superfície de escolha.** Seletor de pele com pré-visualização e i18n dos rótulos; onde fica e quem vê.
7. **Autoridades e registros.** Reconciliar `project.context.md` (`design_skill`), `identity.md` (recusa do acento), `ui-spec` (cool slate, claro por padrão) e o manifesto do protótipo do canal Projetos com a direção selecionada; decidir a relação com `PortalConfig.primaryColor`.
8. **Verificação.** Matriz de contraste como aceitação; `verify:artifact --kind=visual --runtime` por rota e por pele; medir hover e pares com transparência que a exploração não mediu.

## Risks

- **Colisão com a feature ativa.** `project-deploy-channel` está na fase 4 com QA reprovado e `apps/panel/components/features/DeployChannelCard.tsx` modificado na árvore de trabalho; migrar os tokens durante essa fase muda o visual do card no meio da correção. Mitigação decidida na rodada de refinamento: caminho principal é entrar depois do fechamento da fase 4; se o canal ficar parado por mais de uma iteração nas decisões QA-PDC-02 e QA-PDC-03, a primeira fatia entra em branch sincronizada, porque o remapeamento preserva nomes de classe e o card Deploy muda de valor, não de markup. O gatilho é do @planner.
- **Piscada de pele no servidor.** Se o cookie de pele repetir o que aconteceu com o de tema (server action sem chamador), toda abertura mostra a pele errada por um instante. Critério observável acima.
- **Preload de fonte mal configurado.** Com `next/font` cada família vira `@font-face` auto-hospedado e o arquivo só é baixado quando um elemento renderizado usa a família, então uma pele inativa custa bytes de CSS e não de fonte. A exceção é o `preload`, verdadeiro por padrão, que injeta um `link rel=preload` por face e baixaria todas de uma vez. Controle: `preload` verdadeiro só nas faces da pele padrão, provado por rede ao trocar de pele.
- **Diluição da marca.** Forja, Aurora, Cobalto e Solar quebram deliberadamente anti-regras do DNA (cores proibidas, fundo azul). Foram pedidas por nome e cada uma declara a divergência, mas um cliente que veja o painel numa dessas peles não vê a marca AIOSON. Cabe ao produto decidir se peles ousadas ficam como escolha do operador ou como assinatura.
- **Mudança visual ampla de uma vez.** `--color-muted` aparece 131 vezes em 38 arquivos; remapear para `--fumaca` altera contraste em tudo ao mesmo tempo. É o efeito desejado, mas exige uma passada de QA visual por tela, não só por token.
- **Reescrita do gate de UX, decidida.** O dono escolheu tinta como padrão do produto, então a linha `light mode default + dark toggle` em `project.context.md:64` e a seção de cor da `ui-spec` são reescritas nesta mesma feature. O risco que sobra é de registro: se a reescrita não acontecer junto com a entrega, os arquivos de contexto passam a contradizer o produto entregue.
- **Medição incompleta.** Hover, pares com transparência (linhas) e as rotas além da entrada foram inspecionados por snapshot, não por screenshot com verificador; uma reprovação pode aparecer no protótipo canônico.
- **Cor do portal sem uso.** `PortalConfig.primaryColor` é gravado por um input sem validação e não pinta nada. Com o portal recebendo a pele Aioson fixa, o campo fica órfão até a feature que decidir o destino de `apps/portal`, e o dono continua podendo editar uma cor que não aparece em lugar nenhum.
- **Legado deixa de ser reversível** se algum slot além dos dois corrigidos mudar de valor. O padrão declarado da pele passa a escuro por decisão desta rodada, e isso está registrado; o que não pode mudar são os valores de cor.

## Identified gaps

- **Autoridade visual: decidida, falta a mecânica** (nó `sq-002`). A palavra do dono existe por escrito e verbatim (`inputs/user-prompts.md`, item 3) e a seleção da variant-a confirma. O alvo não é trocar um skill por outro: a seção Visual system gate de `.aioson/config.md` diz que o motor de design é um só, que campo em branco resolve para `interface-design` e que `identity.md` é a entrada dele. Rota: `design_skill` em `project.context.md` passa a `interface-design` (ou fica vazio); o @refiner reextrai `.aioson/context/identity.md` a partir da pele Aioson antes da aprovação do briefing; o @product registra a troca de autoridade e reescreve a seção de cor da `ui-spec` no PRD. O manifesto do protótipo aprovado do canal Projetos continua apontando para o skill antigo como evidência histórica e não se edita.
- **Home sem widgets de decisão** (regra `management-home-widgets`, R1-D-25). Decisão do dono: o protótipo canônico reproduz a home como ela é hoje, porque PROM-pp-06 proíbe a pele de mudar composição. A regra fica deslocada por promessa do dono, com a razão registrada no manifesto do protótipo, e R1-D-25 segue com dono no briefing visual do painel.
- **Primitivos de componente ausentes** (R1-D-19: só `button`, `card`, `dialog`). Pele tokeniza o que existe; input, badge, tabela, select e checkbox são markup local por tela e precisam ser remapeados um a um, ou nascer como primitivos antes.
- **Fontes não entregues no protótipo registrado.** O registro da run exige protótipo sem recurso externo, então o `prototype.html` canônico só mostra as faces se estiverem instaladas; a cópia publicada como artefato carrega o Google Fonts. Em produção a entrega é por `next/font` e precisa ser verificada.
- **Verificação por rota.** O verificador de runtime mediu a rota de entrada; hover e pares com alpha não foram medidos.
- **Cookie de tema sem chamador** (`setThemeCookie`, observado nesta sessão). O SSR de tema está quebrado hoje e a pele herda a mesma trilha de código.
- **i18n dos metadados de pele.** Teses e rótulos do seletor não existem nos bundles `pt-BR` e `en`; o canal Repositório e o login já estão fora do i18n (R1-D-28, R1-D-29), o que o seletor não deve repetir.
- **Relação com o portal do cliente: resolvida.** O portal usa uma cópia dos tokens do painel e consome de `PortalConfig` apenas `companyName`. Decisão do dono: o portal recebe o contrato de slots com a pele Aioson fixa, sem seletor. O destino de `apps/portal` como aplicação continua sendo a decisão 9 da auditoria e não é desta feature.
- **Padrão da pele Legado: resolvido.** Com tinta escolhida como padrão do produto, o padrão declarado da Legado passa a escuro, como o prompt corretivo da run pede. Os valores de cor dela não mudam.

## Sources

O pacote `plans/painel-peles/visual-exploration.md` foi inventariado por `aioson briefing:sources . --slug=painel-peles --json` (um arquivo, documentação, política `read`, `needs_intent_question: true`). A intenção não vem do pacote e sim das fontes que ele aponta: a entrada congelada da exploração, com os prompts verbatim do dono, e a seleção feita em conversa nesta sessão. Nenhuma busca web foi realizada; a pesquisa consultada é o cache local da auditoria de 2026-09-03.

O inventário abaixo lista só as fontes sob `plans/` e `researchs/`, como o verificador exige. O que foi consultado fora dessas áreas fica registrado aqui em prosa, com o fingerprint quando o CLI o gravou.

Exploração selecionada (caminhos e SHA-256 registrados pelo CLI dentro de SRC-001; recalculados nesta sessão e idênticos):

- `.aioson/explorations/play-online-skins/runs/variant-a/prototype.html`, `sha256:004a77e961ce2e1e113f4755b8f001e12825aecdcd4e02394f14679cebd36b10`: direção selecionada, contrato de slots, oito peles, rotas por hash, tabela de contraste ao vivo.
- `.aioson/explorations/play-online-skins/runs/variant-a/report.md`, `sha256:15bb626ada3b843443ba48b9b48d9b73418b1af27e1f2d4e35b87f6a56bd04ba`: contrato, tabela de peles, medições, avisos do verificador, mapeamento para produção, prompts reutilizáveis.
- `.aioson/explorations/play-online-skins/inputs/task.md`, `sha256:2e030a4985f57297e4e1fef844d9a81ea2e28f0f9dd9dd16e24613ba4911575e`: objetivo congelado.
- `.aioson/explorations/play-online-skins/intake.json`, `inputs/user-prompts.md` e `inputs/source-map.md`: pacote de entrada congelado, `input_hash` `47fbdba05935af27a3fd5a17730a356ab9b40fefaaf4cb58739774da8b8af92b` no `run-manifest.json`. Os prompts verbatim do dono estão em `inputs/user-prompts.md`, itens 2 e 3; preservar e mudar confirmados estão em `intake.json`.

Código de produção consultado nesta sessão:

- `apps/panel/app/globals.css` (`sha256:9c827b236a43d8b4ec34f86a2c646475af026dff0a377114b60bfcb002552e4b` no source-map da exploração) e `apps/panel/tailwind.config.ts` (`sha256:3803b163a967e92e85251aa6ceafc10781ea4e026ae01aefd431b96227808e2b`): tokens e mapa de utilitários atuais.
- `apps/panel/lib/theme.ts`, `app/layout.tsx`, `components/providers/ThemeProvider.tsx`, `components/features/ThemeToggle.tsx`: cookie de tema, SSR e toggle; `setThemeCookie` sem chamador.
- `apps/core/prisma/schema.prisma` (modelo `PortalConfig`), `apps/panel/app/(panel)/settings/page.tsx`, `apps/panel/lib/portal-actions.ts`: cor do portal; nenhum consumidor em `apps/portal`.

Autoridades de contexto consultadas: `.aioson/context/project.context.md`, `.aioson/context/identity.md`, `.aioson/context/ui-spec-aioson-play-online.md`, `.aioson/briefings/project-deploy-channel/prototype-manifest.md`.

Conversa: sessão com o dono em 2026-09-03, origem do pedido inicial ("visual mais premium já de primeira"), do pedido das peles, da declaração do design system e da seleção da variant-a ("gostei da opção variant-a escolhi ela").

### Source Inventory

| Source | Path | Type | Role | Fingerprint | Usage | Purpose |
|---|---|---|---|---|---|---|
| SRC-001 | plans/painel-peles/visual-exploration.md | documentation | auxiliary | sha256:6b43340f41974c9b69a287d50631232bbc1da82d8050c3eacd1c696112b4e06f | consulted | Pacote promovido: aponta run selecionada, caminhos e fingerprints da exploração; exige separar direção visual de interação e escopo |
| SRC-002 | researchs/play-online-gap-audit-2026/summary.md | research_summary | current_state | sha256:1300fc2c3ae6040c14ee3fbd544f17741d642a912042000300df43674bf4fee0 | consulted | Síntese da auditoria de 2026-09-03: dívida visual, decisões do dono em aberto, rota recomendada |
| SRC-003 | researchs/play-online-gap-audit-2026/files/r1-play-online.md | research_evidence | current_state | sha256:fad9e14e72abcabd1998d3f5fc3d236f2750495069cbba32b12c03f1c287f994 | consulted | Achados R1-D-* e R1-E-* com evidência por arquivo e linha |

Os fingerprints de SRC-002 e SRC-003 foram calculados por `sha256sum` nesta sessão, porque o inspetor só fingerprinta o pacote `plans/painel-peles/`.

### Source Promise Map

| PROM | Promise | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-pp-01 | Existe uma pele chamada Aioson que aplica o design system do dono (Tinta & Ouro) | conversa com o dono, sessão 2026-09-03 | verbatim em `.aioson/explorations/play-online-skins/inputs/user-prompts.md`, itens 2 e 3 | A assinatura do ecossistema no painel | required |
| PROM-pp-02 | Existem peles clássicas além da Aioson | conversa com o dono, sessão 2026-09-03 | `inputs/user-prompts.md` item 2 ("skin mais classicos") | Familiaridade de painel de administração como opção | required |
| PROM-pp-03 | Existem peles com cores mais diferentes e chamativas | conversa com o dono, sessão 2026-09-03 | `inputs/user-prompts.md` item 2 | Expressão além da marca, por escolha do operador | required |
| PROM-pp-04 | O painel parece premium desde a primeira abertura | conversa com o dono, sessão 2026-09-03; SRC-002 | pedido inicial; summary.md seção "visual premium" | Qualidade percebida sem depender de pele ousada; provada pelos critérios observáveis da seção 5 (primeiro render correto, faces entregues, chrome tematizado, matriz de contraste), não por juízo de gosto | required |
| PROM-pp-05 | A direção é a variant-a: oito peles sobre um contrato de slots, cada uma com claro e escuro | conversa com o dono, sessão 2026-09-03; SRC-001 | seleção "gostei da opção variant-a escolhi ela"; SRC-001 "Selected run"; report.md "As oito peles" | Fonte de verdade da forma visual | required |
| PROM-pp-06 | Pele muda paleta, vozes e acabamento; nunca composição, tela, ação ou estado | SRC-001 | pacote "Required preservation"; `intake.json` preserve[0]; report.md "Register e composição" | O painel continua o mesmo produto em qualquer pele | required |
| PROM-pp-07 | Texto e estados medem 4,5:1 nos dois temas; foco e marcadores finos medem 3:1 via `--foco` | SRC-001 | `inputs/task.md` Goal ("medidas por contraste"); report.md "Contraste medido" | Fechar a dívida de contraste por contrato, não por tela | required |
| PROM-pp-08 | A paleta atual sobrevive como pele Legado com o contraste corrigido, para a migração ser reversível | SRC-001 | `intake.json` change[2]; report.md tabela de peles | Sair do sistema antigo sem queimar a ponte | required |
| PROM-pp-09 | Aioson é a pele padrão do painel | SRC-001 | `intake.json` change[1] | A primeira abertura é a marca; polaridade do tema fica na pergunta 1 | required |
| PROM-pp-10 | Na pele Aioson o ouro fica reservado à marca, à ação primária e ao gate | SRC-001 | `intake.json` preserve[2] | Fidelidade ao DNA onde ele é assinatura | required |
| PROM-pp-11 | Estado ativo da navegação com `aria-current` e link de administrar sempre visível, com alvo de 44px no toque | SRC-001 | report.md "Decisões miúdas que valem para todas" | Acessibilidade que o protótipo já carrega; entra nesta feature por decisão do dono | required |
| PROM-pp-12 | O servidor entrega pele e tema corretos no primeiro render, sem piscada | SRC-003 | R1-D-24; `apps/panel/app/layout.tsx` comentário D3-5 | Contrato já existente do architect que a pele não pode quebrar | required |
| PROM-pp-13 | Editor de cor ou pele customizável pelo cliente | conversa com o dono, sessão 2026-09-03 | nenhum pedido nas mensagens do dono; a única cor editável é `PortalConfig.primaryColor`, do portal | Fora do pedido; confirmado nesta rodada que o campo é gravado e não é consumido, e que retirar a coluna pertence à feature que decidir o destino de `apps/portal` | not_applicable |
| PROM-pp-14 | O operador troca de pele e de tema dentro do painel, com pré-visualização antes de aplicar e volta ao padrão | conversa com o dono, sessão 2026-09-03 | `inputs/user-prompts.md` item 2 ("criar peles ... e criar outras"); solution-options.md, superfície de gestão | A troca é a capacidade central da feature; sem ela as oito peles não são alcançáveis | required |
| PROM-pp-15 | Quebra de linha da navegação e das abas no mobile, com alvos por largura de tela | SRC-001 | report.md "Decisões miúdas que valem para todas" | Comportamento de shell que o painel não tem (R1-D-21); roteado ao briefing visual do painel | deferred |

## Open questions

Rodada de refinamento de 2026-09-03: as decisões abaixo foram tomadas pelo dono sobre o review do @refiner e passam a valer como entrada do PRD. O que sobrou não é decisão de produto; cada item tem dono nomeado.

### Decidido

1. **Tema padrão do produto: tinta.** O painel abre na pele Aioson em tinta, como o aioson.com e o Play desktop já abrem. A linha `light mode default + dark toggle` em `project.context.md:64` e a seção de cor da `ui-spec` são reescritas nesta mesma feature. O padrão declarado de cada pele é o tema em que ela abre enquanto ninguém escolheu tema; depois da primeira escolha, o tema da pessoa vale em qualquer pele. O padrão declarado da Legado passa a escuro, sem mexer nos valores de cor dela.
2. **Entram as oito peles**, todas como promessas obrigatórias, em duas fatias verticais: contrato de slots, Aioson e Legado na primeira; Grafite, Papel, Forja, Aurora, Cobalto e Solar na segunda. Nenhuma promessa é rebaixada.
3. **A preferência é por pessoa, em cookie.** Pele e tema em cookies gravados pelo servidor e lidos no `RootLayout`, sem dado novo no banco; quem entra de outro navegador volta ao padrão até escolher de novo. Os dois ficam sem `domain` compartilhado, ao contrário dos cookies de sessão e de locale, porque o portal lê um cookie de mesmo nome e não conhece as peles. Quem alcança o painel hoje é decisão do canal Projetos (QA-PDC-03), não desta feature: quem entra escolhe a própria pele.
4. **A escolha mora em Configurações, num card Aparência**, com pré-visualização das oito peles e do tema, aplicar e redefinir; o atalho de tema continua na topbar. Rótulos em `pt-BR` e `en`, sem repetir os cards que hoje estão fora do i18n.
5. **Interações do protótipo:** entram o estado ativo da navegação e o link de administrar sempre visível com alvo de 44px no toque. A quebra de linha no mobile e os alvos por largura de tela vão para o briefing visual do painel.
6. **A home não muda.** O protótipo canônico reproduz a composição atual em cada pele. Os widgets de decisão que a regra `management-home-widgets` pede continuam com dono no briefing visual, e a razão do deslocamento fica registrada no manifesto do protótipo.
7. **O portal do cliente recebe o contrato de slots e a pele Aioson fixa**, sem seletor e sem cookie de pele, para o cliente final não ficar com o sistema aposentado e para a pele do operador não atravessar. `PortalConfig.primaryColor` não é retirado aqui.

### Em aberto, com dono nomeado

8. `[testable]` **Hover e pares com transparência.** Medir no protótipo canônico os estados de hover e as bordas com alpha em todas as combinações, que a exploração não mediu. Dono: @refiner, na rota do protótipo.
9. `[testable]` **Zero flash no servidor.** Confirmar, com JavaScript desligado e na primeira pintura, que pele e tema saem do cookie. Quem já usa o painel tem o tema gravado só no `localStorage` pelo next-themes: esse valor é honrado uma vez e promovido a cookie, sem obrigar a escolher de novo. Dono: @qa.
10. `[engineering]` **Entrega das fontes.** Não é decisão de produto: `next/font` com todas as faces, `preload` verdadeiro só nas faces da pele padrão e falso nas demais, provado por rede ao trocar de pele. Dono: @planner.
11. `[engineering]` **Momento da migração.** Caminho principal, depois do fechamento da fase 4 de `project-deploy-channel`. Caminho alternativo, branch sincronizada, se o canal ficar parado por mais de uma iteração nas decisões QA-PDC-02 e QA-PDC-03. Dono: @planner ou @pm.

## Additional files

- `.aioson/briefings/painel-peles/solution-options.md`: três formatos de entrega (A, B, C), comparação e recomendação para o @product.
