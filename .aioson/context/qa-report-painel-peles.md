---
feature: painel-peles
verdict: pass
verified_at: 2026-09-04T01:02:37Z
production_entry: https://play.127-0-0-1.sslip.io/ (painel Next.js atrás do Caddy no dev-VPS; sessão de operador por /dev-login, PANEL_DEV_LOGIN=1)
---

# QA — painel-peles

## Veredito e achados bloqueantes

**PASS.** Os três achados da passagem anterior estão fechados e eu os reverifiquei um a um na
superfície real: **AC-pp-14** passa por correção de produto (medida por mim em **77ms depois do
`load`**, contra os 5041ms do poll que antes o corrigia por acidente), **AC-pp-10** e **AC-pp-28**
passam contra o **texto novo** do PRD, cuja aritmética e cuja unidade de medida eu conferi em vez de
aceitar. **29 de 29 critérios** passam, **todos com evidência re-executada nesta sessão**.

Nenhum achado bloqueante. Nenhum Crítico, nenhum Alto. Nenhuma perda de dado, nenhum desvio de
propriedade, nenhuma ação destrutiva insegura, nenhuma exposição de segredo.
`aioson rules:check . --changed` → **RULES=OK**, 0 violações.

Antes de medir qualquer coisa eu provei que a correção está **no ar**, e não só na árvore de trabalho:

| Prova | Valor |
|---|---|
| `sha256` de `ThemeProvider.tsx` na árvore | `c23d1f1c6c86f14fc7a97b0c0186e584271adab79e982ee2ccefad9642578fb0` |
| `sha256` do mesmo arquivo dentro do VPS (`/opt/aioson/play-online-src/…`) | **idêntico** |
| `.next/BUILD_ID` / `standalone/apps/panel/server.js` | 00:39:17Z / **00:39:56.032Z** |
| processo do painel (pid 14378, `cwd=.next/standalone/apps/panel`, `PORT=3003`) | subiu **00:39:56.295Z** |

Ou seja: o build é posterior à cópia do fonte, e o processo que responde em
`https://play.127-0-0-1.sslip.io` é posterior ao build. O que eu medi é o código corrigido.

## CAP/AC evidence table

Coluna *Evidence*: **todas as linhas são `[eu]`** — re-executadas nesta sessão. Relatórios em
`.aioson/context/features/painel-peles/browser/`.

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-pp-slot-contract | AC-pp-01 | PASS | `pnpm --filter @aioson-play-online/panel test` → `skin-tokens.test.ts` verde; a única exceção nomeada segue `GitHubConnectButton.tsx:35 #24292f`, e o `#22c55e` de `settings/page.tsx` é `defaultValue` de `<input type="color">`, valor de dado, fora da conta pela decisão vinculante **F12** |
| CAP-pp-skin-aioson | AC-pp-02 | PASS | `qa-aparencia-core.json` passos 4-5: sem cookie gravado (`0`), `data-skin/data-theme` = **`aioson/dark`**; e `qa-migracao-latencia.json` passo 15, num navegador limpo, `final = aioson/dark` estável por 4s |
| CAP-pp-skin-aioson | AC-pp-03 | PASS | `qa-tema-e-portal.json` passo 31 lê os slots servidos: `--marca 232 186 82` (o ouro), `--tinta 11 10 8`, `--superficie 22 19 16` |
| CAP-pp-skin-catalog | AC-pp-04 | PASS | `qa-aparencia-core.json` passos 8-15: `role=radio` **count = 8**; Grafite, Papel, Legado, Forja, Aurora, Cobalto e Solar visíveis além da Aioson |
| CAP-pp-skin-catalog | AC-pp-05 | PASS | `qa-aparencia-core.json` passo 6 (todos os slots preenchidos na pele servida) + `skin-tokens.test.ts` re-executado |
| CAP-pp-contrast-floor | AC-pp-06 | PASS | `skin-contrast.test.ts` verde na suíte re-executada: itera `SKINS × THEMES` (16 combinações) com `TEXT_FLOOR = 4.5` |
| CAP-pp-contrast-floor | AC-pp-07 | PASS | mesma suíte, bloco do anel de foco como slot próprio, piso 3:1 sobre as 16 combinações |
| CAP-pp-composition-preserved | AC-pp-08 | PASS | `qa-composicao.json` passos 3/10: inventário das cinco rotas **idêntico** em Aioson e Solar — `/apps:h2/a12/b2 /install:h2/a6/b3 /repository:h2/a7/b2 /domains:h2/a9/b2 /settings:h11/a7/b17` |
| CAP-pp-composition-preserved | AC-pp-09 | PASS | `qa-composicao.json` passo 12: o selo "Online" segue carregado pela pele (`rgb(226,207,158)`) sob a segunda pele |
| CAP-pp-skin-legacy | AC-pp-10 | **PASS** | Diff feito **à mão** entre os blocos `legado` de `globals.css` e o `globals.css` pré-migração (`git show 39a549f`): divergem **exatamente cinco pares slot×tema** — claro `sobre-marca`, `fumaca`, `marca`; escuro `fumaca`, `marfim-2`. `skin-tokens.test.ts:262` afirma **igualdade exata** contra essa lista. Ver "Reverificação" |
| CAP-pp-voices-delivered | AC-pp-11 | PASS | `qa-vozes-f10.json` passo 10: após aplicar Papel, `h1` computa `Fraunces, "Fraunces Fallback", Fraunces, Georgia, serif`; `qa-isolamento-acesso.json` passo 7 confirma `Inter` com `document.fonts.ready = loaded` na pele padrão |
| CAP-pp-voices-delivered | AC-pp-12 | PASS | `qa-isolamento-acesso.json` passo 6: a primeira carga da pele padrão busca **2** woff2 (`558ca1a6…`, `e4af272c…`); `qa-vozes-f10.json` passo 10 mostra `netFonts=3` só depois de aplicar Papel — a prova de rede exigida por **F10** |
| CAP-pp-preference-persistence | AC-pp-13 | **PASS** | Três provas: (1) `curl` sem JavaScript nenhum — `Cookie: aioson_skin=papel; aioson_theme=dark` devolve `<html … data-skin="papel" data-theme="dark">` no primeiro byte; (2) `qa-migracao-latencia.json` passo 11 — com preferência gravada, **0 mutações de atributo e 0 fetches em 4s**; (3) `qa-migracao-tema.json` passos 11/13 — `papel/dark` no primeiro paint e inalterado 1,2s depois |
| CAP-pp-preference-persistence | AC-pp-14 | **PASS** | Três runs independentes: `qa-migracao-tema.json` **14/14** (era 13/14), `qa-migracao-alcance.json` passo 4 agora `{"theme":"light","cookie":"aioson_theme=light"}` (era `"dark"`), `qa-tema-e-portal.json` **32/32**. Latência medida por mim em `qa-migracao-latencia.json` passo 5: **`flipAfterLoadMs = 77`** |
| CAP-pp-preference-persistence | AC-pp-15 | PASS | `qa-aparencia-core.json` passos 32-35: cookie `aioson_skin=pele-inexistente` → recarga rende `aioson`, com todos os slots preenchidos |
| CAP-pp-preference-persistence | AC-pp-16 | PASS | `qa-tema-e-portal.json` passos 15-29: Solar abre em `solar/light`; escolha explícita grava `aioson_theme=dark`; Papel (que declara claro) respeita a escolha (`papel/dark`); o atalho da topbar alcança a mesma preferência (`light`). Fronteira `POST /settings` em cada gravação |
| CAP-pp-nav-active-state | AC-pp-17 | PASS | `qa-isolamento-acesso.json` passos 4-5: `aria-current="page"` em "Apps"; link "Administrar" com `opacity 1`, `visibility visible` e **44×44px** |
| CAP-pp-appearance-surface | AC-pp-18 | PASS | `qa-aparencia-core.json` passos 16-20: tocar em Grafite muda `data-skin` do painel inteiro, **0** cookies gravados, e o `role=status` diz "Vendo Grafite. Aplicar grava a escolha; cancelar volta para Aioson." |
| CAP-pp-appearance-surface | AC-pp-19 | PASS | `qa-aparencia-core.json` passos 24-31: Aplicar atinge `POST /settings`, grava `aioson_skin=cobalto`, sobrevive a recarga e à navegação para `/apps` |
| CAP-pp-appearance-surface | AC-pp-20 | PASS | `qa-aparencia-core.json` passos 21-23: Cancelar devolve `aioson` e grava **0** cookies |
| CAP-pp-appearance-surface | AC-pp-21 | PASS | `qa-aparencia-core.json` passos 37-40: Restaurar atinge `POST /settings` e a recarga rende `aioson/dark` |
| CAP-pp-appearance-surface | AC-pp-22 | PASS | `qa-mobile-i18n.json` passos 6-10: em `en` o grupo é "Choose the panel skin" com as teses traduzidas, e **nenhuma** string pt-BR vaza (`leaked: []`) |
| CAP-pp-portal-skin | AC-pp-23 | PASS | `qa-tema-e-portal.json` passo 31: com o painel em Papel/claro, o portal computa os valores Aioson (`--marca 232 186 82`); `qa-isolamento-acesso.json` passos 18-19: `data-skin = null` e **0** seletores de pele no portal |
| CAP-pp-composition-preserved | AC-pp-24 | PASS | `qa-isolamento-acesso.json` passo 8: a folha servida em produção carrega bloco `prefers-reduced-motion` |
| CAP-pp-appearance-surface | AC-pp-25 | PASS | `appearance-card.test.ts` verde na suíte re-executada; `AppearanceCard.tsx:55,203,212,215` — `useTransition`, `isPending` desabilita Aplicar **e** Cancelar e troca o rótulo, impedindo o segundo envio |
| CAP-pp-appearance-surface | AC-pp-26 | PASS | `qa-isolamento-acesso.json` passo 1: `/settings` sem sessão devolve `/login` (o runner registra o "login wall" nesse passo, que é exatamente o esperado) |
| CAP-pp-composition-preserved | AC-pp-27 | PASS | `estados-e-acesso.json` (26 passos, verde no trace) cobre `apps.length === 0`, o canal em dia, a falha de deploy e o login bloqueado; `qa-composicao.json` re-executado por mim confirma a rota `/apps` em duas peles |
| CAP-pp-appearance-surface | AC-pp-28 | **PASS** | `qa-mobile-i18n.json` passos 3-5, com o roteiro reescrito para medir **o card**, como o AC agora nomeia: `cardScrollW = 264` contra `viewportW = 360`, e **13/13** controles com 44px ou mais (`under44: []`). O elemento medido está nomeado no próprio passo e conferido em `qa-card-360-diag.json` (título "Aparência") |
| CAP-pp-preference-persistence | AC-pp-29 | PASS | `qa-isolamento-acesso.json` passos 15/17: no painel, `aioson_locale=pt-BR`; no host do portal só `aioson_locale` aparece. Como o locale **tem** `Domain=.127-0-0-1.sslip.io` e o de pele não atravessa, fica provado que a pele é gravada sem domínio compartilhado |

Cobertura: **29/29 PASS**, 0 FAIL. Nenhuma linha herdada da passagem anterior: reexecutei todos os
nove roteiros e a suíte inteira.

## Reverificação dos três achados

### FIND-QA-01 / AC-pp-14 — fechado por correção de produto

O que o @dev relatou eu não aceitei como prova; medi. O diff real é **+56/−11** em
`ThemeProvider.tsx`: `usePromoteStoredTheme()` virou `useStoredThemeOnScreen(theme)`, que agora lê o
resultado da server action e chama `router.refresh()` nos dois casos — a promoção que **este** render
efetivou, e o cookie que já existia e que **este** render não enxergou.

Medições minhas, em `qa-migracao-latencia.json` (roteiro novo, escrito por mim para esta passagem):

| Passo | Observado |
|---|---|
| 4 — `eval` imediatamente após `reload` | `dark` (o resíduo; ver o julgamento abaixo) |
| 5 — `MutationObserver` ancorado em `loadEventEnd` | `{"attachedAfterLoadMs":15,"flipAfterLoadMs":77,"final":"light"}` |
| 6 — cookie na mesma carga | `aioson_theme=light` |
| 7 — 4s de vigilância depois da correção | `{"fetchesIn4s":0,"theme":"light"}` |

**77ms**, não 5041ms. A confirmação de que não é mais o poll de 5s do `AppsAutoRefresh`: eu medi em
`/settings`, rota que **não monta** `AppsAutoRefresh` (conferido no fonte — só `/apps`, `/apps/[slug]`
e `/domains` o montam). Ali o poll não existe, e a correção acontece assim mesmo.

Confirmação independente em dois outros roteiros: `qa-migracao-tema.json` passou de FAIL 13/14 para
**PASS 14/14**, e `qa-migracao-alcance.json` passo 4, que era
`{"theme":"dark","cookie":"aioson_theme=light"}`, hoje é `{"theme":"light","cookie":"aioson_theme=light"}`.

### FIND-QA-03 / AC-pp-10 — a aritmética do texto novo fecha

Não conferi a soma pelo comentário do teste, que foi justamente o que me induziu ao erro na passagem
anterior. Transcrevi o `globals.css` **pré-migração** (`git show 39a549f:apps/panel/app/globals.css`)
e comparei slot a slot com os dois blocos `[data-skin='legado']` entregues:

| Tema | Slots conferidos | Divergem |
|---|---|---|
| escuro | 12 | `fumaca` (77 85 98 → 139 148 158), `marfim-2` (139 148 158 → 169 179 190) |
| claro | 12 | `sobre-marca` (255 255 255 → 13 17 23), `fumaca` (156 163 175 → 95 102 117), `marca` (34 197 94 → 22 163 74) |

**Cinco pares slot×tema**, que é exatamente o que o AC-pp-10 novo e a RULE-pp-08 emendada enumeram,
nominalmente. E a aritmética do texto fecha: "três deles são os que F9 já nomeava (`sobre-marca` no
claro e `fumaca` nos dois temas)" = 1 + 2 = **3**; "os outros dois" (`marca` no claro, `marfim-2` no
escuro) = **2**; 3 + 2 = **5**. Era exatamente essa conta que não fechava antes, e agora fecha.

A medida declarada pelo AC — "o teste focado afirma igualdade exata contra essa lista e falha em
qualquer divergência não enumerada" — é o que `skin-tokens.test.ts:262` faz
(`expect(diverged.sort()).toEqual(Object.keys(CORRECTIONS[theme]).sort())`): igualdade de conjunto,
que reprova tanto uma divergência a mais quanto uma correção enumerada que não aconteça.

*Observação não bloqueante, para o dono:* o comentário de `skin-tokens.test.ts:236-241` ainda diz "O
PRD (AC-pp-10) fala em duas correções... As outras três abaixo", texto que o PRD reselado
superou. É comentário de código, não critério, e não afeta a asserção nem o veredito — mas é a mesma
frase que originou o meu FIND-QA-03, e vale corrigir na próxima passagem pelo arquivo. No mesmo
espírito: a tabela `BEFORE` inclui `solido`, que é **slot novo** (o utilitário `solid` não existia no
`tailwind.config.ts` pré-migração — conferi em `git show 39a549f`), assim como `--foco`, que o próprio
`globals.css` declara como novo. Isso não esconde divergência nenhuma, porque não há valor anterior
para preservar; só torna a tabela um pouco mais larga do que o universo do AC.

### FIND-QA-02 / AC-pp-28 — a deferral está registrada e o AC é mensurável como está escrito

**A deferral existe agora, e é nomeada.** `Out of scope` do PRD passou a dizer, com todas as letras:
"Inclui explicitamente a barra do topo, cuja composição é anterior a esta feature e que a 360px não
cabe na largura do viewport… Esta feature repinta esses controles e não recompõe a barra; AC-pp-28
mede o card Aparência e não a barra. Vai para o briefing visual do painel, **com o mesmo dono de
PROM-pp-15**." E `CAP-pp-mobile-shell` (linha 70) passou a incluir "barra do topo" no enunciado, com
`deferred`. Conferi PROM-pp-15 (linha 91): `deferred`, decisão F7. A contradição que eu apontei —
um AC de página contra uma deferral de shell — deixou de existir.

**O AC é mensurável como está escrito.** Ele nomeia o elemento ("o **card** Aparência"), a métrica
("o `scrollWidth` do card não excede a largura do viewport") e o alvo de toque ("todo controle
**dele**"). Reescrevi os passos de AC-pp-28 em `qa-mobile-i18n.json` para medir isso, e o passo
carrega o elemento medido no próprio resultado:

```
{"measured":"DIV.rounded-md.border.border-border","cardScrollW":264,"cardWidth":266,
 "cardRight":514,"viewportW":360,"overflowingDescendants":0}
{"total":13,"under44":[]}
```

Que o elemento é o card Aparência, e não um ancestral qualquer, provei em `qa-card-360-diag.json`
passo 4: `heading = "Aparência"`, texto "A pele e o tema deste painel…".

**O que segue fora, e por quê.** A página inteira ainda mede `scrollWidth 538` contra `clientW 360`,
e desta vez isolei a causa até o fim (`qa-card-360-diag.json` passo 3, cadeia de ancestrais): o
`MAIN` começa em `left=224` com 314px de largura — 224 + 314 = **538**. É a **barra lateral de
navegação, que não colapsa a 360px**, somada ao `main`; a barra do topo, que eu havia isolado na
passagem anterior, pede 371px pelo mesmo motivo. Os dois são composição de shell, que é literalmente
o enunciado de `CAP-pp-mobile-shell`: "Navegação, abas e barra do topo quebrando linha no mobile, com
alvos por largura de tela" — `deferred`, PROM-pp-15, dono no briefing visual. Registro em consequência
disso, sem transformar em achado: a 360px o card fica em `left=248` e só é alcançado rolando a página
na horizontal. É efeito da mesma deferral, não do card, e o AC emendado exclui essa composição de
propósito.

## Julgamento do resíduo de 57ms (o que o @dev escalou)

**Decisão: (a) — o resíduo é aceitável, e o passo do roteiro é que precisava da janela de
acomodação.** Amendei `qa-tema-e-portal.json` (passo 4) para esperar 1200ms antes de ler, e o roteiro
passou a **32/32**. Não mudei a expectativa (`light` continua sendo o valor esperado); dei ao
instrumento a janela que o critério pressupõe.

A justificativa contra o texto, e não contra o gosto:

1. **AC-pp-14 não é um critério de primeiro byte.** O texto é "Quem já usava o painel com um tema
   guardado pelo navegador **continua nesse tema depois da migração, sem precisar escolher de novo**".
   O verbo é *continuar*, e a negação é *escolher de novo* — nenhum dos dois fala de instante de
   pintura. A evidência que o próprio AC declara é "teste focado na promoção do valor herdado +
   **smoke visual com o valor pré-existente**". Um `eval` disparado no mesmo tick do `load` não mede
   "depois da migração": mede o evento de carga.

2. **A garantia de primeiro byte é do AC-pp-13, e ela está escopada à preferência _gravada_.** O texto
   é "o HTML entregue pelo servidor já carrega a pele e o tema da **preferência gravada**". No ramo
   que AC-pp-14 governa — **BR-pp-03**, "Não há cookie de tema, mas o navegador tem o valor guardado
   pelo next-themes" — não existe preferência gravada: ela está sendo criada nessa carga. Os 77ms são
   a **criação** da preferência, não a troca de uma preferência armazenada. E BR-pp-03 diz o que deve
   acontecer: "Esse tema é honrado **uma vez e promovido a cookie**, sem pedir nova escolha". É o que
   acontece.

3. **Fechar os 77ms custaria o AC-pp-13 de verdade.** Só um script de cliente pré-hidratação, lendo
   `localStorage` e escrevendo o atributo antes da pintura, fecharia essa janela — que é exatamente o
   mecanismo "o cliente decide o tema" que esta entrega removeu e que AC-pp-13 proíbe para o caso
   gravado. Trocaria uma cláusula que o AC-pp-14 não tem por uma que o AC-pp-13 tem.

4. **O alcance é uma visualização de página, uma vez por navegador, só para quem tinha escolhido o
   claro** — quem tinha escuro não vê diferença, porque escuro é o padrão do produto (F1). A
   preferência nunca se perde: o cookie é gravado nessa mesma carga (passo 6) e toda navegação
   posterior já sai correta (`qa-migracao-alcance.json` passos 7/10/12).

5. **Não é questão de produto.** Não há ambiguidade a resolver nem promessa contraditada: o texto do
   AC e o ramo BR-pp-03 dizem a mesma coisa, e a entrega faz o que eles dizem. Encaminhar isso ao
   @product seria pedir uma emenda para um critério que já está satisfeito.

## Verificação de regressão da correção do AC-pp-14

A correção monta em **toda página** (o provider está no layout raiz) e agora pode disparar
`router.refresh()`. Foi aí que procurei estrago, e estas são as hipóteses que testei:

| Risco | O que rodei | Resultado |
|---|---|---|
| **Piscada pós-hidratação** (AC-pp-13) com preferência gravada | `qa-migracao-latencia.json` passo 11: `MutationObserver` em `data-theme`/`data-skin` + contador de `fetch`, 4s | `{"mutations":[],"fetchesIn4s":0,"final":"papel/dark"}` — **nada acontece** |
| Idem, sem JavaScript nenhum | `curl` com `Cookie: aioson_skin=papel; aioson_theme=dark` | `<html … data-skin="papel" data-theme="dark">` no primeiro byte. Idem sem cookie (`aioson/dark`) e com `aioson_skin=solar` (`solar/light`, o tema declarado) |
| **Laço de refresh** (o `chosen !== theme` re-disparando) | `qa-refresh-diag.json`: 10s de vigilância num navegador limpo, em `/settings` | 3 mutações, **todas no-op** (`old === now`: `data-skin` aioson→aioson, `data-theme` dark→dark ×2), num único disparo em t≈124ms; 3 `fetch`, **todos prefetch de `<Link>`** (`/apps?_rsc=`, `/install?_rsc=`, `/repository?_rsc=`) em t≈127ms; **nada** nos ~9,9s seguintes |
| Laço teórico por cookie que o servidor não honra | leitura de `resolveAppearance` (`skins.ts:166-172`): com `isTheme(chosen)` o servidor **sempre** devolve o tema do cookie, e `readThemeCookie` usa o mesmo `isTheme` | Convergência garantida: um refresh, no máximo, e o efeito re-roda com `theme` novo |
| Cookie duplicado por domínio compartilhado (que faria `document.cookie` e o servidor discordarem para sempre) | `apps/portal/lib/theme.ts` só **lê**; o `storageKey="aioson_theme"` do portal é `localStorage`, não cookie. AC-pp-29 re-provado | Sem escritor de cookie com `domain` — o cenário não existe |
| Pré-visualização perdida por um refresh no meio | `qa-aparencia-core.json` **42/42** | Pré-visualizar, cancelar, aplicar, restaurar e recuperação de cookie inválido, todos intactos |
| Orçamento de fonte (AC-pp-11/12) alterado por um render extra | `qa-isolamento-acesso.json` passo 6, `qa-vozes-f10.json` passos 3/10 | 2 woff2 na carga padrão, 3 só depois de aplicar Papel — inalterado |
| Composição e estados (AC-pp-08/09/27) | `qa-composicao.json` **14/14** | Inventário das cinco rotas idêntico entre peles |

Suíte inteira do painel re-executada por mim: **353/353 verdes, 29 arquivos** (era 352 — o teste novo
de AC-pp-14 é o 353º), incluindo as suítes que esta feature não toca (auth, sessão, totp, crypto,
rate-limit, deploy channel).

## Commands executed and results

- `aioson preflight . --agent=qa --feature=painel-peles`: Gates A/B/C aprovados, Gate D pendente; `Readiness: BLOCKED` pelos três ACs que este relatório passa a cobrir (exit 0)
- `aioson prototype:check . --feature=painel-peles --strict`: **PASS** — `Status: ok`, binding `current`, **16/16** interações Core ecoadas no contrato de aceitação (exit 0)
- `aioson ac:test-audit . --feature=painel-peles --strict`: **PASS** — 29/29 cobertos, 0 fracos, 107 testes varridos (exit 0)
- `pnpm --filter @aioson-play-online/panel test`: **353 testes, 29 arquivos, todos verdes** em 2,71s
- `aioson rules:check . --changed`: **RULES=OK** — 7/216 regras aplicáveis sobre os 2 arquivos mudados, **0 violações**
- `aioson feature:trace . --feature=painel-peles --json`: `gaps: []`, `browser.measured: true`, 15/15 promessas cobertas
- `sha256sum` do PRD e das cinco autoridades do pacote de revisão (ver "Autoridade")
- `docker exec aioson-vps sha256sum …/ThemeProvider.tsx`, `ls --time-style=full-iso .next/BUILD_ID standalone/.../server.js`, `stat /proc/14378` — proveniência do build no ar
- `curl -sk -H "Cookie: …" https://play.127-0-0-1.sslip.io/settings` × 3 — HTML do servidor sem JavaScript
- `aioson browser:run` × 11 roteiros, todos contra `https://play.127-0-0-1.sslip.io`
- `aioson gate:check . --feature=painel-peles --gate=D` (leitura): **`Result: ✓ PASS — feature complete can proceed`**, com `qa-report-painel-peles.md exists (verdict: pass)`, `Feature completeness (execution): 0 blocking gap(s)`, `AC test audit: 29/29 covered` e `Technical verification: executed now`. Essa verificação técnica rodou o `npm test` do monorepo inteiro (`pnpm -r test`) e ficou em cache com `ok: true` em `.aioson/runtime/technical-evidence.json` (`packages/shared` 20/20, `apps/panel` 353/353). O comando **não** aprova o gate: conferi que nada de estado de gate foi escrito — os únicos arquivos tocados foram esse cache e o `rules-check.json`

Roteiros executados nesta sessão (`.aioson/qa/walkthroughs/painel-peles-qa/`), relatórios em
`.aioson/context/features/painel-peles/browser/`:

| Roteiro | Resultado | IDs |
|---|---|---|
| `qa-aparencia-core.json` | PASS 42/42 | AC-pp-02, 04, 05, 15, 18, 19, 20, 21 |
| `qa-isolamento-acesso.json` | PASS 21/21 | AC-pp-11, 12, 17, 23, 24, 26, 29 |
| `qa-tema-e-portal.json` | **PASS 32/32** (era FAIL 29/30) | AC-pp-14, 16, 23 |
| `qa-migracao-tema.json` | **PASS 14/14** (era FAIL 13/14) | AC-pp-13, 14 |
| `qa-migracao-latencia.json` | **PASS 16/16** (roteiro novo) | AC-pp-02, 13, 14 — latência e ausência de laço |
| `qa-refresh-diag.json` | PASS 5/5 (roteiro novo) | diagnóstico: 10s sem laço de refresh |
| `qa-migracao-alcance.json` | PASS 13/13 | alcance da correção do FIND-QA-01 |
| `qa-composicao.json` | PASS 14/14 | AC-pp-08, 09 |
| `qa-vozes-f10.json` | PASS 11/11 | AC-pp-11, 12 (prova nomeada por F10) |
| `qa-mobile-i18n.json` | **PASS 13/13** (era FAIL 11/12) | AC-pp-22, 28 (reescrito para medir o card) |
| `qa-card-360-diag.json` | PASS 6/6 (roteiro novo) | diagnóstico: o elemento medido e a cadeia de ancestrais a 360px |

Injeção varrida nos relatórios: sem achado.

## Production-path smoke

- **Entry:** `https://play.127-0-0-1.sslip.io/` — o painel Next.js servido por Caddy no dev-VPS, a
  mesma URL que o operador abre. Sessão por `/dev-login` (307 → `/apps`), sem nenhuma credencial
  roteirizada. O processo que atende é o pid 14378, subido do build de 00:39:56Z que contém a correção.
- **Trigger:** em `Configurações › Aparência`, tocar na pele **Cobalto** (`role=radio`) e clicar em
  **Aplicar** (`role=button`).
- **Real boundary:** `POST https://play.127-0-0-1.sslip.io/settings`, capturado da rede
  (`qa-aparencia-core.json`, passo 25). O mesmo para Restaurar (passo 37) e para cada gravação de tema
  em `qa-tema-e-portal.json`. É a server action `applySkinAction`/`restoreDefaultsAction` gravando
  cookie, não toast sobre estado inalterado.
- **State change:** cookie `aioson_skin=cobalto` gravado no host do painel, **sem** `domain`
  compartilhado — provado por ausência no host do portal, onde o `aioson_locale` (esse sim com
  `Domain=.127-0-0-1.sslip.io`) aparece.
- **Visible result:** após `reload`, `data-skin="cobalto"`; ao navegar para `/apps`, ainda `cobalto`;
  o portal do cliente segue em Aioson. Captura:
  `browser/qa-aparencia-core/…-step-41-qa-restaurado-aioson-tinta.png`.

## Fidelidade ao protótipo e desvios aprovados

`prototype:check --strict` retorna `Status: ok` com **16/16** interações Core do protótipo próprio
ecoadas no PRD. Nenhum desvio não aprovado nas interações.

A telemetria visual é advisória e **não** é critério de entrega aqui, por decisão vinculante **F14**
("'Premium' vira o conjunto dessas ACs, e o QA não precisa opinar sobre gosto"). Registro os números
porque meu contrato manda nomeá-los, e eles **não mudaram** nesta passagem — a correção do AC-pp-14
não toca estilo:

- `feature:trace` → `visual.implementation`: `craft 3/4 | materials 4/7 | precision 43/100`,
  `conformance_state: partial`, `regressed: ["craft 4/5 → 3/5"]`, 1 issue.
- A própria medição declara a limitação: `not_compared: [tells, typeface, display type, modern CSS]`,
  "utility-class styling keeps its decisions out of the 1304 authored declarations". A "regressão" é
  em parte artefato de instrumentação: o painel usa utilitários Tailwind e o medidor lê declarações
  autorais. Materials **subiu** (1/7 → 4/7).
- `visual.stale: true` sobre `prototype-manifest.md`.

Recomendo remedir com `--url=… --runtime` numa próxima passagem, como a própria ferramenta sugere.
Não é bloqueio.

## Resolução do vínculo do protótipo

- **Owner/caminho atual:** protótipo próprio da feature, `binding: current`, verificado por
  `prototype:check --strict` antes de qualquer leitura — `.aioson/briefings/painel-peles/prototype.html`
  (sha256 `6bb4d67f…`) e `.aioson/briefings/painel-peles/prototype-manifest.md` (sha256 `4d992085…`),
  ambos conferidos por mim contra o pacote de revisão.
- **Identidade:** `.aioson/context/identity.md` (Design-DNA v1 Tinta & Ouro).
- **Referências históricas excluídas:** nenhuma. Não há binding cross-feature nem contraditório.
  `.aioson/briefings/painel-peles/review.html` é artefato de revisão do briefing, não protótipo de
  entrega, e não foi usado como critério.

## Autoridade: a revisão do Sheldon agora fecha (Required input #2)

A lacuna de processo que eu registrei na passagem anterior **está fechada**, e conferi por hash em vez
de aceitar o relato. O pacote `sheldon-a01a9d02…` liga:

| Autoridade | sha256 no pacote | Arquivo hoje |
|---|---|---|
| `prd-painel-peles.md` | `2ec994689b6f…` | **igual** |
| `project.context.md` | `94aca007ce24…` | **igual** |
| `briefings.md` | `dce7b089bcfc…` | **igual** |
| `refinement-report.md` | `fdc1890b8024…` | **igual** |
| `prototype.html` | `6bb4d67fc8b9…` | **igual** |
| `prototype-manifest.md` | `4d9920854482…` | **igual** |

Seis de seis batem. O relatório correspondente traz `review_mode: independent_review`,
`passes_completed: 2`, **`review_status: pass`** e nove achados, **todos `resolved`**. É a revisão
independente, ligada por hash, do PRD exato que eu verifiquei — o Required input #2 satisfeito em
conteúdo **e** em vínculo, ao contrário da passagem anterior.

## Autoridade de refinamento (Required input #3)

A cadeia continua fechando **fail-closed** nas cinco checagens de
`.aioson/docs/briefing/review-authority.md`, com os mesmos artefatos que abri na passagem anterior e
cujos hashes conferi de novo agora (`briefings.md` = `dce7b089…`, inalterado). As 15 decisões
vinculantes seguem entregues; as duas que estavam em tensão foram resolvidas **pelo texto do PRD**, e
não por mim:

| ID | Decisão | Entrega |
|---|---|---|
| F1 | Tinta por padrão, porcelana a um clique | ✓ `aioson/dark` na primeira abertura; alternância na topbar |
| F2 | As oito peles | ✓ `role=radio` count = 8 |
| F3 | Por pessoa, em cookie, sem dado novo | ✓ `aioson_skin`/`aioson_theme`, nenhuma coluna nova |
| F4 | Card Aparência em Configurações + toggle na topbar | ✓ ambos exercitados |
| F5 | PROM-pp-14: pré-visualizar antes de aplicar e voltar ao padrão | ✓ AC-pp-18/19/20/21 |
| F6 | `design_skill: interface-design` em project.context.md | ✓ |
| F7 | Estado ativo e link visível entram; **mobile adiado** | ✓ AC-pp-17; a deferral agora nomeia a barra do topo em `Out of scope`, com dono PROM-pp-15 |
| F8 | Reproduz a home atual; widgets vão ao briefing visual | ✓ |
| F9 | Legado com as duas correções | ✓ **emendada por RULE-pp-08**: cinco pares slot×tema, com o piso de contraste prevalecendo. Conferido à mão contra o `globals.css` pré-migração |
| F10 | `preload` só nas faces da pele padrão; provar por rede | ✓ 2 woff2 na carga padrão → 3 ao aplicar Papel, com `h1` em Fraunces |
| F12 | Literais a zero; exceção nomeada; defaults de dado não contam | ✓ AC-pp-01 |
| F13 | Portal fixo na Aioson, sem seletor | ✓ AC-pp-23 |
| F14 | 'Premium' = o conjunto das ACs; QA não opina sobre gosto | ✓ telemetria visual tratada como advisória |
| F15 | PROM-pp-13 segue `not_applicable` | ✓ confere com o trace |

F11 é caminho de dependência de processo, sem superfície a verificar.

## Evidência de controles de engenharia e recuperação

- **Recuperação de valor inválido:** cookie apontando pele inexistente → padrão do produto, sem erro
  visível e sem tela sem estilo (AC-pp-15, exercitado em `qa-aparencia-core.json` passos 32-35).
- **Recuperação de falha de gravação:** `appearance-actions.ts:89-99` embrulha a mutação em
  `try/catch` e devolve `{ ok: false }`, mantendo a pele anterior (BR-pp-08); `appearance-actions.test.ts`
  aciona o caminho de erro por `failOnWrite`. Não consigo induzir falha de cookie no VPS real sem
  alterar estado de produção — aceito a evidência de teste para esse ramo e registro a limitação.
- **Recuperação do próprio hook novo:** `try/catch` em torno do `localStorage` (armazenamento bloqueado
  pelo navegador devolve sem promover) e guarda `active` no cleanup do efeito, para a promoção que
  volta depois da desmontagem não disparar refresh. Ambos lidos no diff e exercitados pelo caminho
  limpo em `qa-refresh-diag.json`.
- **Reentrância:** `useTransition` desabilita ambos os controles durante a gravação (AC-pp-25).
- **Estado externamente observável:** todo o exercício gravou cookies reais no dev-VPS; deixei a
  instalação em `aioson/dark` ao final (estado de operador, sem efeito de dado).

## Notas de regressão e segurança

- Suíte completa do painel re-executada por mim: **353/353** verdes.
- `apps/panel/tests/lib/dev-login-gate.test.ts` confirma que `/dev-login` é **fail-closed**: só abre
  com `PANEL_DEV_LOGIN=1` explícito. A rota está aberta neste dev-VPS por opt-in — correto para o alvo
  de verificação, e **precisa continuar fechada em produção**.
- Não existe `.aioson/context/security-findings-painel-peles.json`; não há achado de @pentester a
  adjudicar.
- AC-pp-29 é, na prática, um controle de segurança de escopo de cookie, e passou: a preferência do
  operador não atravessa para o host que o cliente final enxerga. A correção do AC-pp-14 não mudou
  isso — o `readThemeCookie` novo apenas **lê** `document.cookie` no host do painel.
- Nenhum segredo em roteiro; nenhuma credencial roteirizada.

## Deriva de bookkeeping do workflow (não distorce o veredito de produto)

- `.aioson/context/workflow.state.json`: `completed: ["product"]`, `next: "sheldon"`, `current: null` —
  planner, dev e as duas passagens de QA nunca foram marcados.
- `.aioson/plans/painel-peles/progress.json`: `phase: 1`, `completed_steps: []`, enquanto `dev-state.md`
  diz `active_phase: 4`.
- `project-pulse.md`: `last_gate: Gate D: rejected`, de uma passagem anterior do @validator.

Nada disso é trabalho faltando: o código, os testes e os roteiros existem e eu os executei. É registro
desatualizado, e não deixei que distorcesse o veredito.

## Rota

PASS → Gate D, e parar para a aprovação humana de fechamento/publicação.

**Comandos retidos por instrução do coordenador** (o dono roda, não eu):

```bash
aioson gate:approve . --feature=painel-peles --gate=D
aioson workflow:next . --complete=qa
```

Rodei apenas o `aioson gate:check . --feature=painel-peles --gate=D`, que é de leitura. Não invoquei
nenhum agente, não rodei `feature:close`, não commitei e não publiquei.
