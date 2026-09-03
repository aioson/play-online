---
feature: painel-peles
status: approved
source_prd: .aioson/context/prd-painel-peles.md
source_briefing: .aioson/briefings/painel-peles/briefings.md
sheldon_review: required
prototype: .aioson/briefings/painel-peles/prototype.html
prototype_status: current
prototype_feature: painel-peles
execution: single
---

# Implementation Plan — painel-peles

## Objective

O operador abre o painel na pele Aioson em tinta, escolhe entre oito peles em
Configurações › Aparência com pré-visualização antes de aplicar, e a escolha
chega correta já no primeiro render do servidor.

## Repository evidence

- **Production entry point:** `apps/panel/app/layout.tsx` (layout raiz que resolve
  tema e locale antes da hidratação) e `apps/panel/app/(panel)/layout.tsx` (grupo
  autenticado). Painel em desenvolvimento por `pnpm dev:panel`, porta 3003.
- **Existing patterns to reuse:**
  - `apps/panel/lib/locale-actions.ts` — preferência por cookie: server action
    grava sem `domain`, com `httpOnly: false`, `sameSite: lax`, `secure` em
    produção, `maxAge` de um ano, e chama `revalidatePath('/', 'layout')`. É o
    molde exato da preferência de aparência.
  - `apps/panel/components/features/LocaleSwitcher.tsx` — controle de
    preferência no cliente com `useTransition` chamando a server action.
  - `apps/panel/lib/theme.ts` — leitura de cookie no servidor com fallback
    tipado, já consumida por `apps/panel/app/layout.tsx`.
  - `apps/panel/components/ui/card.tsx` e `button.tsx` — os dois primitivos que
    a tela de Aparência usa; a página de Configurações já compõe cards.
  - `apps/panel/tailwind.config.ts` — mapa de utilitário para variável CSS com
    `rgb(var(--x) / <alpha-value>)`, que preserva os modificadores de alfa.
- **Test runner:** `pnpm --filter @aioson-play-online/panel test` (vitest run).
  `apps/panel/vitest.config.ts` roda em `environment: 'node'`, inclui
  `tests/**/*.test.ts` e não tem jsdom nem testing-library. O agregador do
  monorepo é `npm test`, que resolve para `pnpm -r test`; hoje só o painel tem
  script de teste.

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility | Os utilitários `muted`, `primary`, `success` e afins aparecem 143 vezes em 39 arquivos de `apps/panel/app` e `apps/panel/components` | Remapear os valores em `apps/panel/tailwind.config.ts` preservando todos os nomes de classe: a migração é troca de valor, não de markup | `pnpm --filter @aioson-play-online/panel typecheck` e `build` na fase 1, mais a varredura de literais | Reverter `globals.css` e `tailwind.config.ts` juntos; nenhum arquivo de tela muda, então não há reversão parcial |
| ssr/hydration | `apps/panel/lib/theme.ts` expõe `setThemeCookie` sem nenhum chamador, e `apps/panel/components/providers/ThemeProvider.tsx` guarda a escolha só em `localStorage` | A server action passa a ser o único escritor da preferência, seguindo `locale-actions.ts`; o layout raiz lê os dois cookies e o provider recebe o valor do servidor | Teste focado dos atributos do cookie e smoke com JavaScript desligado, fase 1 | Sem o cookie, o layout cai no padrão do produto; nenhum dado persistido precisa de volta |
| data/migration | `storageKey: "aioson_theme"` em `localStorage` guarda a escolha de quem já usa o painel | Na primeira renderização sem cookie de tema, promover uma vez o valor herdado do `localStorage` pela mesma server action | Teste focado da promoção e smoke com valor pré-existente, fase 1 | Limpar o cookie devolve o padrão do produto; o valor herdado não é apagado |
| cookie scope | `apps/portal/lib/theme.ts` lê um cookie de nome idêntico, `aioson_theme`, e não conhece as peles | Gravar pele e tema sem `domain`, exatamente como `locale-actions.ts` faz com o locale, e nunca como `session.ts` faz com a sessão | Teste focado que afirma a ausência de `domain`, fase 1 | Nenhuma; a ausência de `domain` é o estado seguro |
| accessibility | Botão primário a 2,30:1 e texto de apoio a 2,33:1, recalculados nesta cadeia a partir de `apps/panel/app/globals.css` | Piso de contraste verificado por teste que lê os blocos de pele e calcula a razão pela fórmula da WCAG 2 | `pnpm --filter @aioson-play-online/panel test`, fase 3 | A pele Legado devolve o painel ao visual anterior sem desfazer o contrato |
| localization | Três cards de `apps/panel/app/(panel)/settings/page.tsx` já estão em pt-BR fixo, fora do i18n | Todo texto novo entra por `next-intl` nos dois bundles, sob a chave `settings.appearance` | Teste focado que compara as chaves dos dois bundles, fase 2 | Reverter o bloco de mensagens; a tela não depende de chave nova para renderizar |
| performance | Oito peles usam seis famílias de fonte; hoje nenhuma face é entregue | `next/font` por família, com `preload: true` só nas faces da pele padrão e `false` nas demais | Inspeção de rede na primeira carga, fases 1 e 3 | Remover as famílias das peles não entregues; as pilhas de fallback preservam hierarquia |
| test environment | `apps/panel/vitest.config.ts` roda só em Node, sem jsdom nem testing-library, e o comentário registra que renderização de componente exigiria essa camada | Manter os testes novos em Node puro: ler o CSS, calcular contraste, afirmar atributos de cookie e comparar os bundles de i18n. O comportamento de componente é provado por smoke, não por adicionar dependência de teste | `pnpm --filter @aioson-play-online/panel test` segue verde sem nova dependência | Nenhuma; nada é adicionado |
| concurrency | Duas abas da mesma pessoa podem aplicar peles diferentes (BR-pp-09) | Última gravação vence, e o cookie é lido a cada requisição, então a outra aba se alinha na navegação seguinte | Coberto por AC-pp-19, fase 2 | Nenhum estado inconsistente sobrevive no servidor |

Concerns inspecionados e **não** acionados, com a fronteira que os descarta:
autorização (a tela vive sob o gate de sessão de `apps/panel/app/(panel)/layout.tsx`
e não cria papel novo); validação de entrada (não há campo livre: a escolha é um
identificador de uma lista fechada); job e fila (nada assíncrono); integração
externa (nenhuma chamada de rede nova); migração de banco (nenhuma coluna nova,
por decisão do dono).

## Execution decision

Execução em DEV único, escolhida pelo dono depois da medição de escala. O plano
tem 22 arquivos, acima do limiar de divisão, mas a medição de `execution:offer`
encontra uma única superfície (frontend 10, compartilhado 9, backend 0) e
nenhuma fase com trabalho
paralelo em arquivos disjuntos: o contrato de slots é um arquivo só, tocado por
todas as fases. Dividir criaria coordenação sem ganho.

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-pp-slot-contract | modify | `apps/panel/app/globals.css` tem dois blocos de tema com valores `--color-*` | apps/panel/app/globals.css | Trocar os dois blocos por blocos de pele com os slots do contrato, mantendo os nomes `--color-*` como alias onde o Tailwind os consome |
| CAP-pp-slot-contract | modify | `apps/panel/tailwind.config.ts` mapeia cada utilitário para `rgb(var(--color-*) / <alpha-value>)` | apps/panel/tailwind.config.ts | Repontar cada utilitário para o slot correspondente, preservando todos os nomes de classe |
| CAP-pp-slot-contract | create | Nenhum módulo do painel enumera peles; `apps/panel/lib/nav-items.ts` é o precedente de lista tipada compartilhada | apps/panel/lib/skins.ts | Registro tipado das peles: identificador, nome, grupo, tema declarado e chave de tese |
| CAP-pp-skin-aioson | modify | O layout raiz já escreve `data-theme` no elemento raiz | apps/panel/app/layout.tsx | Escrever também `data-skin`, resolver as duas preferências no servidor e declarar as faces por `next/font` |
| CAP-pp-skin-aioson | modify | `apps/panel/components/features/DeployGateDialog.tsx` usa `text-[rgb(17_24_39)]` no botão do gate | apps/panel/components/features/DeployGateDialog.tsx | Trocar o literal pelo utilitário do slot de texto sobre perigo |
| CAP-pp-skin-aioson | create | `.aioson/qa/walkthroughs/project-deploy-channel/` é o precedente de roteiro de navegador do projeto | .aioson/qa/walkthroughs/painel-peles/boot.json | Roteiro que sobe o painel e afirma que o HTML do servidor já traz a pele e o tema resolvidos, sem troca depois da hidratação (RG-boot) |
| CAP-pp-voices-delivered | modify | Nenhum arquivo do painel usa `next/font`; as famílias só existem como nome no Tailwind | apps/panel/tailwind.config.ts | Consumir as variáveis de fonte que o layout raiz publica, com pilha de fallback declarada |
| CAP-pp-preference-persistence | modify | `apps/panel/lib/theme.ts` lê o cookie de tema e expõe um escritor sem chamador | apps/panel/lib/theme.ts | Ler pele e tema, com fallback tipado para o padrão do produto e descarte silencioso de valor desconhecido |
| CAP-pp-preference-persistence | create | `apps/panel/lib/locale-actions.ts` é o molde de server action de preferência | apps/panel/lib/appearance-actions.ts | Server action que grava pele e tema sem `domain` e revalida o layout |
| CAP-pp-preference-persistence | modify | `apps/panel/components/providers/ThemeProvider.tsx` sincroniza só o `localStorage` | apps/panel/components/providers/ThemeProvider.tsx | Receber o valor do servidor como verdade e promover uma vez o valor herdado do `localStorage` |
| CAP-pp-preference-persistence | modify | `apps/panel/components/features/ThemeToggle.tsx` chama só `setTheme` do next-themes | apps/panel/components/features/ThemeToggle.tsx | Chamar a server action, no padrão de `LocaleSwitcher.tsx` |
| CAP-pp-preference-persistence | create | Não há teste de preferência em `apps/panel/tests/lib` | apps/panel/tests/lib/appearance-actions.test.ts | Cobrir atributos do cookie, ausência de `domain`, valor desconhecido e promoção do valor herdado |
| CAP-pp-appearance-surface | create | Não existe componente de aparência; `apps/panel/components/features/TwoFactorCard.tsx` é o precedente de card com ação | apps/panel/components/features/AppearanceCard.tsx | Card com grade de peles, pré-visualização, aplicar, cancelar, restaurar e segmento de tema |
| CAP-pp-appearance-surface | modify | `apps/panel/app/(panel)/settings/page.tsx` compõe a pilha de cards de Configurações | apps/panel/app/(panel)/settings/page.tsx | Montar o card de Aparência no topo da pilha |
| CAP-pp-appearance-surface | modify | `apps/panel/i18n/messages/pt-BR.json` tem o namespace `settings` | apps/panel/i18n/messages/pt-BR.json | Acrescentar `settings.appearance` com rótulos, nomes e teses das peles |
| CAP-pp-appearance-surface | modify | `apps/panel/i18n/messages/en.json` espelha o bundle de pt-BR | apps/panel/i18n/messages/en.json | Acrescentar as mesmas chaves em inglês |
| CAP-pp-appearance-surface | create | O contrato de harness declara o fluxo central como critério de runtime | .aioson/qa/walkthroughs/painel-peles/aparencia.json | Roteiro que pré-visualiza, aplica, recarrega e afirma que a pele permanece (RG-smoke) |
| CAP-pp-skin-legacy | modify | Os valores atuais de `apps/panel/app/globals.css` são a paleta que a pele Legado preserva | apps/panel/app/globals.css | Bloco da pele Legado com os valores atuais e exatamente duas correções de contraste |
| CAP-pp-skin-catalog | modify | O bloco da pele Aioson e o da Legado ja existem em `apps/panel/app/globals.css` depois da fase 2 | apps/panel/app/globals.css | Acrescentar os blocos de Grafite, Papel, Forja, Aurora, Cobalto e Solar, cada um nos dois temas. As entradas correspondentes entram no registro criado na fase 1 |
| CAP-pp-skin-catalog | create | Não há teste que percorra tokens de tema | apps/panel/tests/lib/skin-tokens.test.ts | Afirmar que toda pele declara todo slot nos dois temas, que a Legado só diverge nos dois valores corrigidos, e que não há cor literal de estilo fora da lista de exceções |
| CAP-pp-contrast-floor | create | Nenhum teste do painel mede contraste | apps/panel/tests/lib/skin-contrast.test.ts | Ler os blocos de pele e falhar abaixo de 4,5:1 em texto e 3:1 no anel de foco |
| CAP-pp-composition-preserved | modify | Os estados de ciclo de vida usam os utilitários de estado que o mapa repontou | apps/panel/tailwind.config.ts | Garantir que `app-idle`, `bridge-*`, `sidecar-active` e `app-running` apontem para os slots de estado corretos |
| CAP-pp-nav-active-state | modify | `apps/panel/components/features/Sidebar.tsx` renderiza `Link` sem `aria-current` | apps/panel/components/features/Sidebar.tsx | Marcar a rota atual com `aria-current` e barra no metal do produto |
| CAP-pp-nav-active-state | modify | `apps/panel/components/features/AppLauncherTile.tsx` esconde o link de administrar com `opacity-0` até o `group-hover` | apps/panel/components/features/AppLauncherTile.tsx | Deixar o link sempre visível, com alvo de 44px no toque |
| CAP-pp-portal-skin | modify | `apps/portal/app/globals.css` repete os blocos de token do painel | apps/portal/app/globals.css | Substituir pelos slots com o bloco da pele Aioson fixo, sem `data-skin` |
| CAP-pp-portal-skin | modify | `apps/portal/tailwind.config.ts` repete o mapa do painel | apps/portal/tailwind.config.ts | Repontar os utilitários para os slots, preservando os nomes de classe |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pp-slot-contract | 1 | apps/panel/app/globals.css, apps/panel/tailwind.config.ts, apps/panel/lib/skins.ts | `pnpm --filter @aioson-play-online/panel typecheck` e `build` + abrir o painel por `pnpm dev:panel` e conferir que nenhuma tela perdeu cor |
| CAP-pp-skin-aioson | 1 | apps/panel/app/layout.tsx, apps/panel/components/features/DeployGateDialog.tsx, .aioson/qa/walkthroughs/painel-peles/boot.json | Abrir o painel sem cookie e ver a pele Aioson em tinta pela entrada normal |
| CAP-pp-voices-delivered | 1 | apps/panel/tailwind.config.ts | Inspecionar as fontes carregadas na rota de entrada e confirmar as faces da pele padrão |
| CAP-pp-preference-persistence | 1 | apps/panel/lib/theme.ts, apps/panel/lib/appearance-actions.ts, apps/panel/components/providers/ThemeProvider.tsx, apps/panel/components/features/ThemeToggle.tsx, apps/panel/tests/lib/appearance-actions.test.ts | `pnpm --filter @aioson-play-online/panel test` + recarregar com JavaScript desligado e ver o tema correto no HTML do servidor |
| CAP-pp-appearance-surface | 2 | apps/panel/components/features/AppearanceCard.tsx, apps/panel/app/(panel)/settings/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, .aioson/qa/walkthroughs/painel-peles/aparencia.json | `pnpm --filter @aioson-play-online/panel test` + pré-visualizar, aplicar, cancelar e restaurar pela entrada normal, com recarga |
| CAP-pp-skin-legacy | 2 | apps/panel/app/globals.css | `pnpm --filter @aioson-play-online/panel test` + comparar a pele Legado com o painel anterior à migração |
| CAP-pp-skin-catalog | 3 | apps/panel/app/globals.css, apps/panel/tests/lib/skin-tokens.test.ts | `pnpm --filter @aioson-play-online/panel test` + escolher cada uma das oito peles pela entrada normal |
| CAP-pp-contrast-floor | 3 | apps/panel/tests/lib/skin-contrast.test.ts | `pnpm --filter @aioson-play-online/panel test` |
| CAP-pp-composition-preserved | 3 | apps/panel/tailwind.config.ts | Percorrer lista de apps, detalhe e gate em duas peles e confirmar as mesmas telas, ações e estados |
| CAP-pp-nav-active-state | 4 | apps/panel/components/features/Sidebar.tsx, apps/panel/components/features/AppLauncherTile.tsx | Navegar pelo painel e confirmar a seção marcada e o link de administrar visível sem ponteiro |
| CAP-pp-portal-skin | 4 | apps/portal/app/globals.css, apps/portal/tailwind.config.ts | `pnpm --filter @aioson-play-online/portal typecheck` e `build` + abrir o portal e trocar a pele no painel sem que o portal mude |

## Phase 1 — O painel abre na identidade nova e o tema para de piscar

- **CAP/AC:** CAP-pp-slot-contract, CAP-pp-skin-aioson, CAP-pp-voices-delivered,
  CAP-pp-preference-persistence · AC-pp-01, AC-pp-02, AC-pp-03, AC-pp-11,
  AC-pp-12, AC-pp-13, AC-pp-14, AC-pp-15, AC-pp-29
- **User-visible outcome:** abrir o painel mostra a pele Aioson em tinta, com as
  faces reais carregadas. Alternar o tema pelo botão da barra do topo passa a
  sobreviver ao recarregar, e o HTML que o servidor entrega já vem no tema certo,
  sem troca depois da hidratação.
- **Implementation:** substituir os dois blocos de tema de `globals.css` pelo
  contrato de slots com o bloco da pele Aioson nos dois temas; repontar o mapa de
  utilitários; criar o registro de peles com Aioson; ler as duas preferências no
  layout raiz e declarar as faces por `next/font`; criar a server action de
  aparência no molde de `locale-actions.ts`, sem `domain`; ligar o toggle de tema
  a ela e promover uma vez o valor herdado do `localStorage`; trocar o literal do
  botão do gate pelo utilitário do slot. O contrato de harness
  já está escrito em `.aioson/plans/painel-peles/harness-contract.json`, com
  `RG-build` e `RG-boot` cobertos por esta fase; o DEV escreve o roteiro de
  navegador que `RG-boot` executa. `RG-migrate` foi removido porque a feature não
  toca o banco.
- **Create:** apps/panel/lib/skins.ts, apps/panel/lib/appearance-actions.ts,
  apps/panel/tests/lib/appearance-actions.test.ts,
  .aioson/qa/walkthroughs/painel-peles/boot.json
- **Modify:** apps/panel/app/globals.css, apps/panel/tailwind.config.ts,
  apps/panel/app/layout.tsx, apps/panel/lib/theme.ts,
  apps/panel/components/providers/ThemeProvider.tsx,
  apps/panel/components/features/ThemeToggle.tsx,
  apps/panel/components/features/DeployGateDialog.tsx
- **Verification:** `pnpm --filter @aioson-play-online/panel test`,
  `pnpm --filter @aioson-play-online/panel typecheck`,
  `pnpm --filter @aioson-play-online/panel build`, e o painel vivo por
  `pnpm dev:panel` com JavaScript desligado na primeira pintura.
- **Done when:** sem cookie, a primeira pintura do painel é a pele Aioson em
  tinta; com o tema alternado, o HTML do servidor já vem no tema escolhido e
  nenhuma tela perdeu cor.

## Phase 2 — O operador escolhe a pele em Configurações

- **CAP/AC:** CAP-pp-appearance-surface, CAP-pp-skin-legacy · AC-pp-10, AC-pp-16,
  AC-pp-18, AC-pp-19, AC-pp-20, AC-pp-21, AC-pp-22, AC-pp-25, AC-pp-26, AC-pp-28
- **User-visible outcome:** Configurações ganha o card Aparência com as peles
  disponíveis, cada uma com miniatura e tese. Tocar numa pele mostra o painel
  inteiro nela sem gravar; aplicar grava e sobrevive ao recarregar; cancelar e
  restaurar o padrão voltam. A pele Legado devolve o visual anterior.
- **Implementation:** acrescentar o bloco da pele Legado com as duas correções de
  contraste; criar o card de Aparência com a grade agrupada, a barra de
  pré-visualização presente em repouso e as quatro ações; montá-lo no topo da
  pilha de Configurações; acrescentar as chaves nos dois bundles de i18n; escrever
  o roteiro de navegador do fluxo central, que é o que `RG-smoke` executa.
- **Create:** apps/panel/components/features/AppearanceCard.tsx,
  .aioson/qa/walkthroughs/painel-peles/aparencia.json
- **Modify:** apps/panel/app/globals.css,
  apps/panel/app/(panel)/settings/page.tsx,
  apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json
- **Verification:** `pnpm --filter @aioson-play-online/panel test` e o painel vivo:
  pré-visualizar, aplicar, recarregar, cancelar, restaurar, e a mesma tela a 360px
  sem rolagem horizontal.
- **Done when:** a pele aplicada sobrevive ao recarregar, a pré-visualização não
  grava nada, e restaurar devolve Aioson em tinta.

## Phase 3 — As oito peles com o contraste verificado

- **CAP/AC:** CAP-pp-skin-catalog, CAP-pp-contrast-floor,
  CAP-pp-composition-preserved · AC-pp-04, AC-pp-05, AC-pp-06, AC-pp-07,
  AC-pp-08, AC-pp-09, AC-pp-24, AC-pp-27
- **User-visible outcome:** as oito peles aparecem no card, agrupadas em
  assinatura, clássicas e chamativas, cada uma escolhível nos dois temas, e
  trocar de pele não muda nenhuma tela, ação ou estado.
- **Implementation:** acrescentar as seis peles restantes ao registro e ao CSS,
  cada uma com os dois temas e as faces que usa; escrever o teste de tokens e o
  teste de contraste; conferir que os utilitários de ciclo de vida apontam para os
  slots de estado corretos.
- **Create:** apps/panel/tests/lib/skin-tokens.test.ts,
  apps/panel/tests/lib/skin-contrast.test.ts
- **Modify:** apps/panel/app/globals.css, apps/panel/lib/skins.ts (estendido, criado na fase 1),
  apps/panel/tailwind.config.ts, apps/panel/app/layout.tsx,
  apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json
- **Verification:** `pnpm --filter @aioson-play-online/panel test` com os dois
  testes novos verdes, e a passagem visual pelas dezesseis combinações com
  movimento reduzido ativo numa delas.
- **Done when:** o teste de contraste falha se qualquer par cair abaixo do piso, e
  a lista de apps, o detalhe e o gate são os mesmos em todas as peles.

## Phase 4 — Navegação marcada e o portal na mesma identidade

- **CAP/AC:** CAP-pp-nav-active-state, CAP-pp-portal-skin · AC-pp-17, AC-pp-23
- **User-visible outcome:** a navegação marca a seção atual, o link de administrar
  de cada app fica visível sem depender do ponteiro, e o portal do cliente passa a
  usar a pele Aioson, sem herdar a escolha do operador.
- **Implementation:** marcar a rota atual na navegação lateral; tornar o link de
  administrar sempre visível com alvo maior no toque; levar o contrato de slots e
  o bloco da pele Aioson para o portal, sem `data-skin` e sem cookie de pele. No
  mesmo passo, reescrever a linha do gate de UX em
  `.aioson/context/project.context.md` e a seção de cor de
  `.aioson/context/ui-spec-aioson-play-online.md`, que ainda declaram claro por
  padrão e cores frias.
- **Modify:** apps/panel/components/features/Sidebar.tsx,
  apps/panel/components/features/AppLauncherTile.tsx,
  apps/portal/app/globals.css, apps/portal/tailwind.config.ts,
  .aioson/context/project.context.md,
  .aioson/context/ui-spec-aioson-play-online.md
- **Verification:** `pnpm --filter @aioson-play-online/panel test`,
  `pnpm --filter @aioson-play-online/portal typecheck` e `build`, mais o portal
  aberto antes e depois de trocar a pele no painel.
- **Done when:** o portal renderiza na pele Aioson, trocar a pele no painel não o
  altera, e nenhum registro de contexto continua declarando o sistema aposentado.
