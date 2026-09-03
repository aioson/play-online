---
feature_slug: painel-peles
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-09-03T21:58:28.397Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-09-03T21:58:28.397Z
---
## Why

_(preencher manualmente — PRD não encontrado ou sem seção de Vision/Problem)_

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files: []
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:56c0ebf4478f3386c1a38f0e349496a9020eff55271a635761e35d4a5f2be6c7 -->
**2026-09-03T22:19:46.418Z** | @dev | _Agent Trail_

Fase 1 concluida (CAP-pp-slot-contract, CAP-pp-skin-aioson, CAP-pp-voices-delivered, CAP-pp-preference-persistence). Implementado via apps/panel/app/globals.css (contrato de slots + pele Aioson nos dois temas, em trio RGB com alfa companheiro em --linha/--linha-2/--sombra), apps/panel/lib/skins.ts (registro tipado + COLOR_UTILITY_SLOTS, consumido pelo tailwind.config.ts e pelos testes), apps/panel/tailwind.config.ts (todo utilitario repontado, nenhum nome de classe alterado), apps/panel/app/layout.tsx (data-skin + data-theme resolvidos no servidor, faces por next/font com preload), apps/panel/lib/theme.ts + lib/appearance-actions.ts (leitura e escrita da preferencia, cookie sem domain), ThemeProvider.tsx (valor do servidor forcado + promocao unica do localStorage), ThemeToggle.tsx (grava no servidor). Verificacao: pnpm --filter @aioson-play-online/panel typecheck/build/test verdes (263 testes, 18 novos em tests/lib/appearance-actions.test.ts); harness C2, C3, RG-build e RG-boot verdes. Smoke de producao: dev-vps em https://play.127-0-0-1.sslip.io, boot.json 25/25 passos, AC-pp-01/02/03/11/13/16 provados no painel rodando, incluindo a guarda anti-piscada (localStorage em dark nao vence o cookie em light). Desvios: (1) o literal do gate virou text-danger-fg e o accent-primary de tres arquivos virou accent-focus (RULE-pp-02), (2) shadow-[0_24px_48px_rgb(0_0_0/0.18)] em ui/dialog.tsx virou shadow-modal e bg-[var(--color-bg)] em wizard/InstallTerminal.tsx virou bg-bg -- duas literais que a varredura do PRD nao tinha encontrado, (3) os leitores de token de deploy-gate-dialog.test.ts e deploy-channel-card.test.ts passaram a ler os blocos de pele pelo mesmo mapa do Tailwind, (4) o script dev:panel da raiz passava '--' literal e nunca subia, corrigido, (5) RG-boot/RG-smoke apontam para https://play.127-0-0-1.sslip.io e nao 127.0.0.1:3003, porque o dev server do Windows nao alcanca o MariaDB do VPS.

<!-- sha256:f87c53ad788b7bfe46c0c13d7cfeaec3b951564fdda9daca3a335e5fb3c43608 -->
**2026-09-03T22:31:38.827Z** | @dev | _Agent Trail_

Fase 2 concluida (CAP-pp-appearance-surface, CAP-pp-skin-legacy). Implementado via apps/panel/components/features/AppearanceCard.tsx (barra de previa presente em repouso, grade agrupada por role=radiogroup, aplicar/cancelar/restaurar, segmento de tema), apps/panel/app/(panel)/settings/page.tsx (card no topo da pilha), apps/panel/app/globals.css (blocos da pele Legado nos dois temas), apps/panel/lib/skins.ts (entrada legado + Appearance.themeChosen para a previa abrir no tema que aplicar produziria), i18n pt-BR e en (namespace settings.appearance, aditivo). A miniatura de cada pele declara o proprio data-skin/data-theme e herda os slots reais da pele que representa, em vez de repetir hexa: nenhuma cor literal entra no componente. Verificacao: 274 testes verdes, 11 novos em tests/lib/appearance-card.test.ts (AC-pp-04, 18, 20, 22, 25, 28 pelo renderer de servidor do React + paridade dos dois bundles). Smoke: aparencia.json 33/33 passos no painel rodando, AC-pp-04/08/10/18/19/20/21 provados -- previsualizar nao grava, aplicar sobrevive ao recarregar e vale no painel inteiro, cancelar volta, restaurar devolve aioson/dark. Desvios: (1) vitest.config.ts passou a compilar JSX com o runtime automatico (mesma escolha do Next), sem o que renderToStaticMarkup quebra em componente que nao importa React; (2) button.tsx trocou focus-visible:ring-primary por ring-focus (RULE-pp-02); (3) THEMES passou a listar dark primeiro, a ordem do segmento no prototipo; (4) o teste de paridade de i18n mora em tests/lib/appearance-card.test.ts em vez de arquivo proprio, porque o plano nao lista arquivo de teste na fase 2. ATENCAO PARA QA/PRODUCT: AC-pp-10 diz 'exatamente duas correcoes' na pele Legado, e os valores medidos do prototipo divergem em mais pontos -- no tema claro --marca (22 163 74) e --produto/--vivo (21 128 61) se separam por papel, porque um verde que preenche legivelmente nao escreve legivelmente, e --marfim-2 no escuro sobe para 169 179 190 quando a fumaca herda o 139 148 158 antigo. A intencao (Legado preserva o visual anterior, corrigido onde o contraste reprovava) esta cumprida; a contagem literal de duas correcoes, nao. skin-tokens.test.ts na fase 3 enumera cada divergencia com a razao.

<!-- sha256:0c704046da34e5af529c055a9eceae1bad43862feed6d5c59baa12cfc3eb6ac6 -->
**2026-09-03T22:50:22.001Z** | @dev | _Agent Trail_

Fase 3 concluida (CAP-pp-skin-catalog, CAP-pp-contrast-floor, CAP-pp-composition-preserved). As seis peles restantes entraram em globals.css nos dois temas, geradas do prototipo aprovado; skins.ts registra as oito; layout.tsx entrega as seis familias por next/font com preload:false nas exclusivas das peles nao-padrao; i18n ganhou nome e tese de cada uma nos dois bundles. Testes novos: skin-tokens.test.ts (12) e skin-contrast.test.ts (49). Suite em 332 verdes. DEFEITOS ENCONTRADOS E CORRIGIDOS pela medicao das 16 combinacoes: (1) text-primary media 1,89:1 na Solar clara e 3,12:1 na Legado clara -- a marca clara preenche e nao escreve, entao text-/border-/ring-primary passaram para o slot --foco por um utilitario proprio, primary-ink, em 57 usos de 22 arquivos (RULE-pp-02, AC-pp-07); (2) o anel da Legado clara media 2,91:1 sobre a superficie elevada e --foco passou de 22 163 74 para 21 128 61, que e slot novo sem valor anterior a preservar; (3) a fumaca reprovava sobre bg-subtle em papel, forja e aurora no claro (4,31 / 4,46 / 4,47) e desceu de 1 a 3 degraus de RGB, a mesma calibracao por medicao que o DNA ja registra para a porcelana Aioson; (4) h1/h2/h3 herdavam a voz de estrutura e a serif de titulo da pele Papel nunca chegava a tela -- globals.css passou a declarar font-family: var(--voz-titulo) nos cabecalhos. Pares com transparencia: AC-pp-06 e a tabela do prototipo medem so pares solidos, e a questao aberta do PRD sobre hover e transparencia segue com dono; ficam medidos em WASH_FLOOR=4.2, o piso que as paletas aprovadas alcancam em repouso, para pegar regressao sem re-decidir paleta. Smoke: peles-passagem.json 62/62 passos no painel rodando, 16 capturas, mesma contagem de alvos de navegacao e conteudo nas oito peles, Fraunces medida aplicada na Papel e --foco medido distinto de --marca na Aurora.

<!-- sha256:737f02725eabcf64fd12fe40bf50a7aa9538c2a4c989e289dabca9f678f63c30 -->
**2026-09-03T23:21:59.081Z** | @dev | _Agent Trail_

Fase 4 concluida (CAP-pp-nav-active-state, CAP-pp-portal-skin). Sidebar.tsx marca a rota atual com aria-current e barra no metal do produto, com isCurrent tratando rota mais funda e a entrada que carrega consulta propria; AppLauncherTile.tsx deixou o link de administrar sempre visivel com alvo de 44px. O portal recebeu o contrato de slots: apps/portal/app/globals.css com o bloco da pele Aioson fixo nos dois temas, tailwind.config.ts importando o mesmo COLOR_UTILITY_SLOTS do painel, 248 referencias --color-* remapeadas em shell.css e nos seis componentes do shell, e o padrao de tema alinhado a tinta. Registros reescritos: a linha do gate de UX em project.context.md e a secao de cor de ui-spec-aioson-play-online.md, que declaravam claro por padrao e cool slate. Verificacao: 352 testes verdes, 11 novos em nav-active-state.test.ts; navegacao-e-portal.json 24/24 e estados-e-acesso.json 26/26 no stack real, AC-pp-17, 23, 24, 26 e 27 provados. Desvios da fase: (1) apps/portal/app/layout.tsx e lib/theme.ts entraram no escopo -- o portal passou a entregar Inter e JetBrains Mono e a abrir em tinta, porque uma pele e paleta E vozes e o portal ficaria com a paleta nova numa tipografia e polaridade diferentes do produto; (2) os dois gradientes de ambiente do portal (page.tsx e shell.css) pintavam o verde e o ciano do sistema aposentado por cima da paleta nova e passaram para os slots; (3) AppearanceCard.tsx foi dividido em PreviewBar, SkinGrid e ThemeSegment depois de rules:check apontar 167 linhas logicas.

<!-- sha256:7f6721fe8c52e440675facdf3cdb5d3e15873494b7505cb54794fe4c0e2bce94 -->
**2026-09-03T23:22:18.719Z** | @dev | _Agent Trail_

ABERTO PARA O QA, com numeros. (1) AC-pp-10 diz 'exatamente duas correcoes' na pele Legado e a implementacao tem cinco, cada uma enumerada com a razao em skin-tokens.test.ts: no claro --sobre-marca (2,30:1 em branco), --fumaca (2,33:1) e --marca, que se divide por papel porque o verde que preenche legivelmente nao escreve legivelmente; no escuro --fumaca e --marfim-2, que sobe um degrau quando a fumaca toma o valor dele. A intencao de AC-pp-10 esta cumprida; a contagem literal, nao. Decisao de produto, nao de implementacao. (2) Pares com transparencia: AC-pp-06 e a tabela do prototipo medem so pares solidos, e a questao aberta do PRD sobre hover e transparencia segue com dono. Medidos aqui em WASH_FLOOR=4.2 nas lavagens de repouso (5% e 10%); as de hover (20%) ficam fora, como a evidencia aprovada declara. Se o dono quiser 4,5:1 tambem nas lavagens, ou a paleta muda ou a lavagem some, e as duas coisas sao decisao dele. (3) verify:artifact --kind=visual reporta craft 1/4 e regressao contra o prototipo, mas o proprio relatorio diz por que: 'utility-class styling keeps its decisions out of the 448 authored declarations'. O analisador estatico nao ve atraves das utilidades do Tailwind, e as rotas da matriz do prototipo (#apps-vazio, #publicando, #falha, #login-*) nao existem no painel real, entao os 12 'no visible structural state marker' medem rotas que redirecionam para o login. As faces sao entregues de verdade: 41 arquivos woff2 no build e dois link rel=preload as=font medidos no documento servido (AC-pp-11 e AC-pp-12 no boot.json e no peles-passagem.json). (4) A mesma corrida mediu dois alvos abaixo de 44px no mobile, os campos e o botao do formulario de login (296x38 e 296x40). E pre-existente e cai em PROM-pp-15, o comportamento mobile do shell, que o dono adiou para o briefing visual do painel. (5) rules:check devolve RULES=OK; ficam dois avisos de tamanho: globals.css com 539 linhas (limite 500), que sao os dezesseis blocos de pele, e AppearanceCard com 75 linhas logicas (limite 60) depois da divisao.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
