# Relatório da variante de exploração — Peles — Aioson, clássicas e ousadas

<!-- aioson:visual-exploration-report -->

## Proveniência da execução

- Host: claude
- Modelo solicitado: claude-fable-5-1
- Modelo resolvido: claude-fable-5-1 (o modelo da própria sessão do @refiner; nenhuma delegação nesta run)
- Estratégia de resolução: native
- Política de contexto: isolated (input congelado em `inputs/`, hash `47fbdba0…`)
- Status: concluída em 2026-09-03
- Artefatos: `runs/variant-a/prototype.html` (auto-contido, mock-only) e este relatório

## Resumo da entrada

**Objetivo.** Um sistema de peles (skins) para o painel do Play Online sobre um único contrato de tokens, trocável em runtime por `data-skin`, cada pele com claro e escuro. A pele que aplica o Design-DNA Tinta & Ouro (variant-d da exploração `aioson-ecosystem-identity` no aioson-com) chama-se **Aioson**. Além dela, peles clássicas (neutras, familiares em painel de administração) e peles com cores mais diferentes e chamativas, todas mostradas sobre as superfícies reais do painel, com os estados alcançáveis e o contraste medido.

**Preservar.** Layout, navegação e hierarquia do painel atual (`apps/panel/app/(panel)/layout.tsx`, `lib/nav-items.ts`): pele muda paleta, vozes e acabamento, nunca a composição. Semântica de estado do ciclo de vida do app (rodando, instalando, erro, parado) e de terminal (sucesso, erro, aviso). Ouro reservado à marca, à ação primária e ao gate na pele Aioson. Claro e escuro em toda pele. `prefers-reduced-motion` em qualquer dispositivo de pele. Modal do design system para ação destrutiva e para o gate de produção.

**Mudar.** O painel deixa de ter uma paleta fixa (navy + verde do `aioson-play-os-ui`) e passa a ter um contrato de slots de pele. A pele padrão passa a ser Aioson, com o cobre como metal do produto Play e a patina como verde vivo. A paleta atual sobrevive como pele clássica **Legado**, com o contraste corrigido, para a migração ser reversível. Os acentos do tema claro são re-resolvidos para contraste, fechando a dívida medida em `.aioson/context/identity.md`.

**Superfícies, ações e estados exigidos.** Shell (topbar com hostname, e-mail do dono e alternância de tema; sidebar com a navegação curada Apps · Catálogo · Repositório · Domínios · Configurações · Logs, com estado ativo). Lista de apps com as duas entradas de publicação e tiles em quatro estados (online, instalando, erro em crash-loop, e o tile de adicionar). Detalhe do app com o card Deploy do canal Projetos em quatro estados (pendência com três entregas e exigência de migrate; em dia; publicando; falha com pendência preservada), escolha de ambiente, gate de produção com os quatro elementos exigidos por paridade com o desktop (passos irreversíveis, saída de status, classificação do que muda, backup a confirmar que habilita o botão), banco gerenciado, domínio e HTTPS, informações e zona de perigo com confirmação digitada. Login em três estados (normal, aioson.com indisponível, bloqueado por tentativas). Página de tokens com os dezesseis slots lidos ao vivo, tabela de contraste calculada no navegador, as três vozes e a declaração de onde a pele diverge do DNA.

## Direção e decisões de design

### O contrato de slots

Uma pele é um bloco `:root[data-skin="…"]` mais um bloco `[data-theme="light"]` (ou o inverso, para peles claras por padrão). O painel referencia o slot, nunca o hex.

| Slot | Papel |
|---|---|
| `--tinta`, `--tinta-2` | fundo da página e fundo alternado (barras) |
| `--superficie`, `--superficie-2`, `--solido` | card, superfície elevada, menus e modais |
| `--marfim`, `--marfim-2`, `--fumaca` | texto principal, secundário, apoio e metadados |
| `--linha`, `--linha-2` | borda e borda forte |
| `--marca`, `--sobre-marca` | marca, ação primária e gate; o texto que pousa sobre a marca |
| `--produto` | o metal do produto: navegação ativa, links, chips |
| `--vivo`, `--aviso`, `--perigo`, `--sobre-perigo`, `--neutro` | rodando e sucesso; aviso; erro e ação destrutiva; texto sobre perigo; rascunho e parado |
| `--foco`, `--sombra` | anel de foco e marcadores finos; cor da sombra |
| `--r-sm`, `--r-md`, `--r-lg` | raios de controle, card e modal |
| `--voz-estrutura`, `--voz-titulo`, `--voz-humana`, `--voz-maquina` | as três vozes do DNA, mais a face de título quando a pele a separa |

Na pele Aioson os nomes do DNA existem como aliases (`--ouro`, `--cobre`, `--patina`, `--prata`) sobre os mesmos slots, para o vocabulário do DNA sobreviver no código.

**Por que `--foco` é um slot separado.** Uma cor de marca clara demais, como o amarelo da pele Solar sobre a porcelana, serve como preenchimento com texto escuro (8,05:1) mas não como marcador fino (1,96:1). O anel de foco, o `accent-color` de caixa de seleção e qualquer marcador de dois pixels usam `--foco`, que em todo tema claro é a versão escura do metal. Foi a única falha das duzentas e oito medições, e a decisão de contrato que a resolve vale para qualquer pele futura.

### Register e composição

Register **operate** (nó `vq-026` do brain): superfície que o cliente opera todo dia, onde o eixo premium é familiaridade e precisão, não ornamento. A composição é a do painel real; nenhuma pele adiciona ou remove tela, ação ou estado. Cada pele tem no máximo um dispositivo próprio, e todos param sob `prefers-reduced-motion`.

### As oito peles

| Pele | Grupo | Padrão | Tese | Vozes | Dispositivo | Onde diverge do DNA |
|---|---|---|---|---|---|---|
| **Aioson** | assinatura | tinta (escuro) | Tinta quente, luz de porcelana, ouro como batuta e cobre como metal do Play. O DNA sem mexer na composição | Inter · Georgia itálico · JetBrains Mono | batuta no eyebrow (D-01), pauta como divisor (D-02), poeira de ouro atrás do login (D-04, estática no claro e com movimento reduzido) | Nada na composição. Duas calibrações medidas: fumaça porcelana `#6F6555` (o `#7D7362` do pacote mede 3,99:1 sobre a tinta clara) e perigo tinta `#F07070` (o `#E25D5D` mede 4,4:1 sobre a superfície). Aviso segue a semântica de terminal do DNA: cobre |
| **Grafite** | clássica | escuro | Grafite neutro, um único acento de aço, verde e âmbar só como estado | IBM Plex Sans · Georgia itálico · IBM Plex Mono | divisor tracejado | Azul-aço como acento e cinzas neutros, contra "nenhum azul estrutural" e "cinzas quentes"; ouro e cobre não aparecem |
| **Papel** | clássica | claro | Papel e tinta de caneta: títulos em Fraunces, marca em azul-nanquim, vinho como metal do produto | Inter, títulos em Fraunces · Fraunces itálico · JetBrains Mono | divisor de linha dupla; hero do login pautado como folha; raios quase retos | Marca em azul-nanquim; títulos em serif (o DNA reserva o serif à intenção humana) |
| **Legado** | clássica | claro | O painel de hoje, navy + verde, com o contraste corrigido | Inter · Georgia itálico · JetBrains Mono | nenhum | É o sistema pré-DNA inteiro. Existe para a migração ser reversível. Correções: `--sobre-marca` escuro no claro (2,28:1 → 5,74:1) e fumaça de 2,3:1 para 5,28:1 |
| **Forja** | ousada | escuro | Sangue de boi e brasa: laranja incandescente como marca, botão primário com brilho de metal quente | Manrope · Georgia itálico · JetBrains Mono | brilho no botão primário; eyebrow em gradiente de brasa | Paleta de fogo, vizinha do território vermelho/preto que o DNA manda evitar; ouro não aparece |
| **Aurora** | ousada | escuro | Petróleo profundo com magenta e verde-água; faixa de aurora na barra do topo | Inter · Georgia itálico · JetBrains Mono | faixa magenta→verde-água sob a topbar; hero do login em gradiente | Magenta e verde-água na família que o DNA proíbe; fundo azul-petróleo |
| **Cobalto** | ousada | escuro | Cobalto saturado com coral; pílulas em vez de cantos, ícones redondos. No claro, o cobalto vira a marca e o coral vira o produto | Manrope · Georgia itálico · JetBrains Mono | navegação ativa sublinhada em coral; raios em pílula | Fundo azul; coral como marca (listado nos "não fazer" do DNA) |
| **Solar** | ousada | claro | Luz do meio-dia: fundo de sol, tinta nanquim, marca amarela com texto escuro | Inter · Fraunces itálico · JetBrains Mono | marcador de sol no eyebrow; hero do login com nascente | Amarelo como marca; raios maiores; no claro a marca só serve como preenchimento (ver `--foco`) |

### Decisões miúdas que valem para todas

- O link de administrar no tile é sempre visível e tem alvo de 30px no mouse e 44px no toque (o painel real o esconde até o hover, `AppLauncherTile.tsx:105-111`).
- A navegação tem estado ativo (`aria-current`) com barra no metal do produto; o painel real não tem (`Sidebar.tsx:39-52`).
- Badges levam a cor de estado no texto porque todas as cores de estado foram calibradas para 4,5:1 sobre a superfície nos dois temas; a regra do `identity.md` de "acento só na tinta e na borda" existia porque os acentos do painel real não passavam.
- Todo texto de metadados usa `--fumaca`, calibrada para 4,5:1 sobre fundo e card em todas as dezesseis combinações. Isso substitui o `--color-muted` de 2,3:1.
- Chrome do navegador tematizado da própria pele: `::selection`, `caret-color`, `scrollbar-color`, `:focus-visible` e `accent-color`.

## Linha do tempo da iteração

1. **Build inicial** (2026-09-03): oito peles, quatro superfícies, contrato de slots, tabela de contraste ao vivo, guia de primeira abertura, roteamento por hash `#<vista>/<pele>/<tema>`.
2. **Primeira medição** (`browser:snapshot` + `verify:artifact --kind=visual --runtime --screenshots`): veredito `fail` com três problemas reais: URL do tile cortada por reticências (desktop e mobile), grade de apps 15px abaixo da dobra no mobile, vinte e três alvos de toque abaixo de 44px; mais sessenta e oito espaçamentos fora da grade de 4px.
3. **Correções**: URL e nome do tile passam a quebrar linha em vez de cortar; no mobile a navegação e as abas quebram linha em vez de rolar, a ficha da pele some abaixo de 640px, os alvos sobem para 44px por largura de tela (não só por `pointer: coarse`), a topbar esconde o e-mail; os espaçamentos foram alinhados à grade (de 68 fora para 7); o marcador `data-aioson-primary` foi para o seletor de peles, que é o diferencial desta exploração; os estados do card Deploy ganharam `data-state`.
4. **Segunda medição**: veredito `pass`, nenhum problema; restam avisos discutidos abaixo.
5. **Contraste por pele**: dezesseis snapshots da rota `#tokens/<pele>/<tema>`, treze pares cada. Uma falha: Solar claro, marca amarela como marcador fino sobre a porcelana, 1,96:1. Decisão de contrato: marcadores finos e anel de foco usam `--foco`; o par medido passa a ser `--foco / --superficie`. Re-medição: 4,89:1, todas as combinações passam.

### Prompts do usuário recebidos

<!-- aioson:user-prompts -->

1. Criar um sistema de peles (skins) para o painel do Play Online: a pele Aioson (Design-DNA Tinta & Ouro), peles classicas e peles com cores mais ousadas, todas sobre o mesmo contrato de tokens, com claro e escuro, medidas por contraste
2. (shared · verbatim, 2026-09-03) "Uma coisa que quero que você faã é criar peles, poderia colocar o nome desta skin de Aioson e criar outras com skin mais classicos e outros com cores mais diferentes e chamativas"
3. (shared · verbatim, 2026-09-03, mensagem anterior que fixa a autoridade visual) "O design system do meu projeto é: \"C:\dev\aioson-com\.aioson\explorations\aioson-ecosystem-identity\runs\variant-d\design-dna\""

## Validação e limitações

### O que foi executado

- `aioson browser:snapshot` (Playwright Chromium empacotado no CLI) na rota de entrada e em dezesseis rotas `#tokens/<pele>/<tema>`.
- `aioson verify:artifact . --kind=visual --file=… --runtime --screenshots --advisory`, duas vezes (antes e depois das correções). Resultado final: `verdict: pass`, zero problemas. Métricas: fontes entregues naquela medição (o arquivo ainda carregava as seis famílias do Google Fonts; nenhuma não entregue), movimento desenhado com três keyframes aplicados e `prefers-reduced-motion` efetivo, estados presentes na rota de entrada `loading`, `error`, `disabled`, `focus`, sete espaçamentos fora da grade, aderência a token 47% (os blocos que **definem** as peles contam como literais para o medidor; fora deles o CSS referencia slots), profundidade por borda e sombra.
- **Fontes, depois da medição:** o registro da run exige protótipo sem recurso externo, então o link do Google Fonts foi removido do `prototype.html`; as faces ficam nomeadas com pilhas de fallback reais (Segoe UI, Cascadia Code, Georgia) e só aparecem se estiverem instaladas na máquina. A cópia publicada como artefato carrega as mesmas seis famílias pelo Google Fonts, e em produção a entrega é por `next/font`.

### Contraste medido (13 pares × 16 combinações)

Valores mínimos por combinação, todos acima do exigido (4,5:1 para texto; 3:1 para o anel de foco):

| Pele | Escuro | Claro |
|---|---|---|
| Aioson | 5,14 (fumaça sobre card) | 4,89 (produto, aviso e perigo sobre card) |
| Grafite | 5,25 (fumaça sobre card) | 4,94 (fumaça sobre fundo) |
| Papel | 5,33 (fumaça sobre card) | 4,62 (fumaça sobre fundo) |
| Legado | 5,62 (fumaça e neutro sobre card) | 5,02 (produto, vivo e aviso sobre card) |
| Forja | 5,51 (fumaça sobre card) | 4,89 (neutro sobre card) |
| Aurora | 6,22 (fumaça sobre card) | 4,86 (fumaça sobre fundo) |
| Cobalto | 5,50 (perigo sobre card) | 4,99 (fumaça sobre fundo) |
| Solar | 5,96 (perigo sobre card) | 4,89 (produto sobre card; foco 4,89) |

Botão primário (texto sobre a marca) entre 4,93:1 (Forja claro) e 11,43:1 (Solar escuro). Botão destrutivo entre 5,20:1 (Aioson claro) e 7,29:1 (Forja escuro).

### Avisos do verificador e a razão de cada um

- **Home de gestão sem widgets de decisão.** Composição está fora do escopo de uma pele; o achado pertence ao painel real (`R1-D-25` da auditoria) e vai para o briefing visual, não para esta exploração.
- **Craft weight 30/100 abaixo da barra de marca (60).** A barra de marca mede superfícies de persuasão. Esta é uma superfície de operação em register `operate` (`vq-026`): face entregue, sistema de acabamento tokenizado e chrome tematizado são o que ela deve, e estão presentes; tipo a 96px, mídia fotográfica e composição fora da grade seriam estranheza sem propósito num painel.
- **Eyebrow acima do título.** É o dispositivo D-01 (batuta) do DNA e o eyebrow em mono da voz "máquina"; o brief o pede por nome.
- **Primeira dobra 71% vazia no desktop.** A dobra é bancada da exploração mais cabeçalho e grade de apps; num painel de operação a dobra é a lista, não uma vitrine.
- **Repetição de paleta com o projeto aioson-com.** É intencional e é a tese: a pele Aioson **é** o DNA do aioson-com; as outras sete diversificam.
- **Estado `empty` não detectado na rota de entrada.** O estado vazio do card Deploy ("em dia") vive na rota `#em-dia` e está marcado com `data-state="empty"`; o verificador por `--file` mede só a rota de entrada.

### Matriz de rotas

- entrada: `prototype.html#painel`
- detalhe com pendência: `prototype.html#pendencia`
- gate de produção aberto: `prototype.html#gate`
- em dia: `prototype.html#em-dia` | state=empty
- publicando: `prototype.html#publicando` | state=loading
- falha no deploy: `prototype.html#falha` | state=error
- login: `prototype.html#login`; `#login-indisponivel`; `#login-bloqueado` | state=error
- tokens por pele e tema: `prototype.html#tokens/<aioson|grafite|papel|legado|forja|aurora|cobalto|solar>/<dark|light>`
- qualquer vista com pele e tema fixos: `#<painel|detalhe|login|tokens>/<pele>/<tema>`

### Limitações

- Mock-only: nenhum backend, nenhuma integração; publicar, desinstalar e o gate simulam o resultado com temporizadores. Recarregar reseta o estado do card; a pele e o tema escolhidos persistem em `localStorage`.
- As fontes vêm do Google Fonts; sem rede o navegador cai nas pilhas de fallback declaradas.
- O verificador de runtime mediu a rota de entrada; as demais rotas foram inspecionadas por snapshot de DOM, não por screenshot.
- A tabela de contraste é calculada no próprio navegador pela fórmula da WCAG 2 a partir dos hex dos slots; pares com transparência (linhas) não entram.
- Estados de hover não foram medidos.

## Mapeamento para produção

- **Onde entra:** `apps/panel/app/globals.css` troca os quatro blocos de token por blocos `:root[data-skin]`; `apps/panel/tailwind.config.ts` remapeia os nomes de utilitário para os slots (`primary` → `--marca`, `success`/`app-running` → `--vivo`, `danger` → `--perigo`, `muted`/`label` → `--fumaca`), preservando os nomes de classe para a migração ser majoritariamente troca de valores. A semântica de ciclo de vida (`app-idle`, `bridge-*`, `sidecar-active`) mapeia para `--neutro`, `--produto` e `--vivo`.
- **Atributo de pele:** `data-skin` no `<html>`, gravado em cookie ao lado do `aioson_theme` para o SSR sair certo (o painel hoje não grava o cookie de tema, `R1-D-24`).
- **Fontes:** `next/font` com Inter, JetBrains Mono e Georgia do sistema para a pele Aioson; as outras faces só se as peles correspondentes entrarem no produto.
- **Pele Legado:** os valores atuais de `globals.css` com duas correções (`--color-primary-fg` escuro no claro; `--color-muted` para `#5F6675`/`#8B949E`).
- **Conflito a resolver antes do PRD:** `PortalConfig.primaryColor` (um segundo sistema de cor editável pelo cliente, `R1-D-9`) e o vínculo `design_skill: aioson-play-os-ui` no `project.context.md` e no manifesto do protótipo aprovado do canal Projetos.
- **O que não é pele e fica para o briefing visual:** primitivos de componente (input, badge, tabela, select), comportamento mobile do shell, estado ativo da navegação, i18n do canal Repositório e do login.

## Prompts reutilizáveis

<!-- aioson:reusable-prompts -->

### Prompt exato de geração

<!-- aioson:exact-generation-prompt -->

```text
# Visual exploration task

<!-- aioson:visual-exploration-task -->

## Goal

Criar um sistema de peles (skins) para o painel do Play Online: a pele Aioson (Design-DNA Tinta & Ouro), peles classicas e peles com cores mais ousadas, todas sobre o mesmo contrato de tokens, com claro e escuro, medidas por contraste

## Preserve

Layout, navegacao e hierarquia do painel atual (apps/panel/app/(panel)/layout.tsx, lib/nav-items.ts): pele muda paleta, vozes e acabamento, nunca a composicao. Semantica de estado do ciclo de vida do app e de terminal. Ouro reservado a marca, acao primaria e gate na pele Aioson. Claro e escuro em toda pele. prefers-reduced-motion em qualquer dispositivo. Modal do design system para acao destrutiva e gate de producao.

## Change

O painel passa a ter um contrato de slots de pele em vez de uma paleta fixa. A pele padrao passa a ser Aioson (Tinta & Ouro), com cobre como metal do produto e patina como verde vivo. A paleta navy + verde atual sobrevive como pele Legado, com contraste corrigido. Os acentos do tema claro sao re-resolvidos para contraste.

## Required surfaces, actions, and states

Shell (topbar, sidebar com nav curada e estado ativo), lista de apps (duas entradas de publicacao, tiles online/instalando/erro/adicionar), detalhe do app (card Deploy em pendencia/em dia/publicando/falha, escolha de ambiente, gate de producao com passos irreversiveis, saida de status, classificacao e backup a confirmar; banco gerenciado; dominio e HTTPS; informacoes; zona de perigo com confirmacao digitada), login (normal, aioson.com indisponivel, bloqueado), pagina de tokens com contraste medido ao vivo.
```

### Prompt one-shot reutilizável

<!-- aioson:one-shot-prompt -->

```text
Você é o design lead. Construa um único arquivo HTML auto-contido, mock-only, que reproduza fielmente o painel AIOSON Play Online (topbar com hostname e dono; sidebar Apps · Catálogo · Repositório · Domínios · Configurações · Logs com estado ativo; lista de apps com as CTAs "Instalar do Catálogo" e "Conectar Repositório" e tiles online/instalando/erro; detalhe do app com o card Deploy do canal Projetos em quatro estados, gate de produção com passos irreversíveis, saída de status, classificação e backup a confirmar, banco gerenciado, domínio, informações e zona de perigo; login em três estados) e ofereça N peles sobre um único contrato de slots CSS (--tinta, --tinta-2, --superficie, --superficie-2, --solido, --marfim, --marfim-2, --fumaca, --linha, --linha-2, --marca, --sobre-marca, --produto, --vivo, --aviso, --perigo, --sobre-perigo, --neutro, --foco, --sombra, raios e três vozes: estrutura sans, intenção humana serif itálico, máquina mono). A pele "Aioson" aplica verbatim o Design-DNA Tinta & Ouro (tokens em aioson-com/.aioson/explorations/aioson-ecosystem-identity/runs/variant-d/design-dna/tokens.css) com calibrações só onde a medição exigir, documentadas. Adicione peles clássicas neutras e peles ousadas, cada uma com claro e escuro e um padrão declarado, cada uma declarando onde diverge do DNA. Toda cor de texto e de estado deve medir 4,5:1 sobre fundo e card nos dois temas; o anel de foco e marcadores finos usam --foco e medem 3:1. Inclua uma página de tokens que leia os slots ao vivo e calcule o contraste no navegador. Register operate: composição do painel intacta, no máximo um dispositivo visual por pele, tudo estático sob prefers-reduced-motion. Roteie por hash #<vista>/<pele>/<tema> para medição por navegador.
```

### Sequência incremental

<!-- aioson:incremental-prompt-sequence -->

1. Contrato de slots e a pele Aioson a partir do `tokens.css` do DNA; página de tokens com contraste ao vivo; medir e calibrar só o que reprovar.
2. Shell e lista de apps sobre os slots; estado ativo da navegação; tiles em quatro estados.
3. Detalhe do app: card Deploy com quatro estados e simulador; gate; banco; domínio; zona de perigo com confirmação digitada.
4. Login em três estados; dispositivo da pele Aioson (poeira de ouro) estático no claro e com movimento reduzido.
5. Peles clássicas (Grafite, Papel, Legado) e ousadas (Forja, Aurora, Cobalto, Solar), cada uma com os dois temas; medir as dezesseis combinações; separar `--foco` quando a marca não servir como marcador.
6. Mobile: navegação e abas quebram linha, alvos de 44px por largura, ficha some abaixo de 640px; verificar a dobra.
7. `verify:artifact --kind=visual --runtime` até `pass`; snapshot por rota.

### Prompt corretivo para a próxima run

```text
Mantenha o contrato de slots e as oito peles. Corrija: (1) os sete espaçamentos restantes fora da grade de 4px (margin-top 14px, gap 2px, margin-right 6px, gap 14px); (2) declare a matriz de rotas num manifesto para o verificador medir cada estado e cada pele em runtime, não só a rota de entrada; (3) meça os estados de hover; (4) se o dono escolher tinta como padrão do produto, inverta o padrão da pele Legado para escuro e registre. Não mude composição, não adicione widgets ao painel nesta exploração: isso pertence ao briefing visual.
```
