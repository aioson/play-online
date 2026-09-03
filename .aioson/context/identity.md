---
kind: identity
scope: brand
source: intent
generated_by: refiner
design_skill: aioson-play-os-ui
extracted_from: apps/panel/app/globals.css
recorded_at: "2026-09-03"
---

# Identidade visual — AIOSON Play Online

Este registro **não inventa um sistema**. Ele persiste o que o produto já usa em
produção, que até agora vivia só como CSS e como um skill instalado, sem estar
disponível como registro de identidade para as superfícies seguintes.

Origem: `apps/panel/app/globals.css`, que por sua vez declara ter sido gerado a
partir de `.aioson/installed-skills/aioson-play-os-ui/references/design-tokens.md`.
`source: intent` porque o sistema foi originado pelo projeto, não extraído de
imagens de referência de terceiros.

Foi escrito durante o protótipo de `project-deploy-channel`, quando ficou claro
que a ausência do registro fazia toda superfície nova parecer origination sem
âncora, mesmo quando ela copiava fielmente o painel existente.

## Design pillars

1. **O shell é o produto.** O painel instala, roda e orquestra apps de terceiros.
   A identidade mora na moldura; o app instalado herda token para parecer nativo
   sem copiar o shell.
2. **Densidade antes de impacto.** Nenhuma tela aqui é vitrine. O operador vem
   resolver algo, e a escala de tipo serve leitura em coluna estreita, não
   apresentação.
3. **Precisão como acabamento.** O eixo premium deste produto é exatidão: token
   no lugar de literal, ritmo na grade, todo estado alcançável marcado. Ornamento
   não compra nada aqui.
4. **Cor é semântica, nunca decoração.** Cada acento carrega um estado do ciclo
   de vida de um app. Uma cor sem estado por trás não entra.
5. **Claro é o default, escuro é alternativa.** Decisão de UX já aprovada no gate
   do projeto. A troca é por `data-theme` no elemento raiz, e nenhum token pode
   existir em só um dos dois blocos.

## Palette

Tokens em canal RGB separado por espaço, para permitir modificador de alfa
(`rgb(var(--color-primary) / .08)`).

| Papel | Token | Claro | Escuro |
|---|---|---|---|
| Fundo da página | `--color-bg` | `243 245 248` | `13 17 23` |
| Superfície de card | `--color-card` | `255 255 255` | `22 27 34` |
| Superfície sutil | `--color-subtle` | `228 232 239` | `31 41 55` |
| Texto principal | `--color-fg` | `17 24 39` | `230 237 243` |
| Texto secundário | `--color-secondary` | `75 85 99` | `139 148 158` |
| Texto apagado | `--color-muted` | `156 163 175` | `77 85 98` |
| Borda | `--color-border` | `221 226 234` | `33 38 45` |
| Acento primário | `--color-primary` | `34 197 94` | mesmo |
| Aviso | `--color-warning` | `245 158 11` | mesmo |
| Perigo | `--color-danger` | `239 68 68` | mesmo |
| Info | `--color-info` | `34 211 238` | mesmo |

**O verde `34 197 94` é a cor do produto**, não uma escolha de superfície. Ele
carrega o estado "rodando" de um app instalado, que é o desfecho que o produto
inteiro persegue. Uma superfície nova que trocasse o acento estaria dizendo que
pertence a outro produto.

### Contraste — a regra e a dívida

**Regra: texto atinge 4.5:1 contra a superfície em que ele pousa, nos dois
temas.** Acento é cor de *superfície* (tinta de fundo, borda, marcador), não de
texto, a menos que a medição prove que passa.

Medido em Chromium durante o protótipo de `project-deploy-channel`, o que a
paleta atual entrega para **texto**:

| Token | vs fundo claro | vs card claro | vs card escuro |
|---|---|---|---|
| `--color-fg` | 16.24 | 17.74 | 14.64 |
| `--color-secondary` | 6.92 | 7.56 | 5.62 |
| `--color-label` | 4.43 | 4.83 | 3.77 |
| `--color-muted` | **2.32** | **2.54** | **2.30** |
| `--color-primary` / `success` | **2.09** | **2.28** | 7.59 |
| `--color-warning` | **1.97** | **2.15** | 8.05 |
| `--color-danger` | **3.45** | **3.76** | 4.60 |
| `--color-info` | **1.65** | **1.81** | 9.57 |

**A causa é de origem.** Este sistema nasceu *dark-first* e o claro virou default
depois. Os acentos nunca foram re-resolvidos para o fundo claro, e é por isso que
a coluna escura passa e a clara não. `--color-muted` falha nos dois.

Consequência prática, até que os tokens sejam decididos:

1. Texto que precisa ser lido usa `--color-fg` ou `--color-secondary`. Nunca
   `--color-muted`, que hoje não passa em tema nenhum.
2. Badge e callout levam o acento na **tinta e na borda**; o texto vai em
   `--color-fg`.
3. Link não depende de cor para ser link: sublinhado permanente.

Semântica de ciclo de vida, herdada do skill: `--color-app-idle`,
`--color-install-pending`, `--color-bridge-connecting`, `--color-bridge-connected`,
`--color-sidecar-active`, `--color-app-running`. Estado de app usa esses tokens,
nunca as cores de aviso genéricas.

## Typography

- UI: **Inter**, com `system-ui, sans-serif` como fallback real.
- Código, token, hash e caminho: **JetBrains Mono**.
- Âncora de 13px no corpo e 14px em título de card. A escala não sobe para
  display porque nenhuma superfície do painel é vitrine.
- Onde dígitos alinham em coluna (data, contagem, hash), `font-variant-numeric:
  tabular-nums`.
- Pesos em uso: 400 corpo, 500 ênfase de link, 600 título e rótulo.

## Spacing

Múltiplos de **4px**, sem exceção. Valor fora da grade é defeito, não estilo.

| Token | Valor | Uso típico |
|---|---|---|
| `--s1` | 4px | respiro interno de badge, offset de marcador |
| `--s2` | 8px | gap entre controles irmãos |
| `--s3` | 12px | padding de callout, altura de linha de lista |
| `--s4` | 16px | padding de card |
| `--s5` | 20px | padding de modal |
| `--s6` | 24px | gutter de coluna |
| `--s8` / `--s12` | 32px / 48px | ritmo vertical de página |

## Radius

Escala com o tamanho do componente.

| Token | Valor | Onde |
|---|---|---|
| `--radius-sm` | 6px | badge, input, botão |
| `--radius-md` | 10px | card, callout |
| `--radius-lg` | 14px | painel, modal, janela |
| `--radius-pill` | 999px | marcador redondo, thumb de scrollbar |

## Motion

Animação aqui é **feedback de estado**, nunca ornamento: `pulse` em status
transitório, `spin` em ação em andamento, transição de 180ms em hover e foco.

Sob `prefers-reduced-motion: reduce`, a animação **para num quadro visível** em
vez de sumir. Quem pediu menos movimento continua vendo o estado. Esse tratamento
já está em `globals.css` e vale para toda superfície nova.

## Signature moves

1. **Profundidade por borda.** Card se separa do fundo por 1px de borda mais uma
   sombra de 1px. A única superfície que ganha sombra grande é a que bloqueia o
   resto: o modal. Isso torna "algo está bloqueando" legível sem ler nada.
2. **Chrome do navegador tematizado da própria paleta.** `::selection`,
   `caret-color`, scrollbar e anel de foco saem dos tokens, não do padrão do
   sistema operacional. É onde um produto denso parece cuidado.
3. **Par rótulo/valor em grade de duas colunas com a primeira fixa.** Nunca
   `justify-between`: em card largo isso abre um vazio que o olho precisa
   atravessar, e não alinha valores entre linhas.

## Component structure notes

- **Card** é a unidade de agrupamento, e só se justifica por agrupamento
  semântico, limite de interação ou estado. Card dentro de card é ruído; a
  alternativa é linha, divisor ou seção.
- **O detalhe de um app** compõe cards empilhados: ações, canal de versão nova,
  banco gerenciado, zona de perigo, informação. Um canal novo entra como card
  próprio nesse empilhamento, não como aba nem como página.
- **Modal** é a única superfície flutuante, e é obrigatório para mudança de
  status difícil de reverter. Nunca `alert`, `confirm` ou `prompt` nativo
  (`.aioson/rules/status-change-confirmation.md`).
- **Primitivos hoje**: `apps/panel/components/ui/button.tsx` e `card.tsx`.
  Qualquer primitivo novo entra em `components/ui/`, com estado de foco e
  semântica de teclado, e não como markup local que a próxima tela copia errado.

## O que este sistema recusa

1. **Trocar o acento por superfície.** O verde é do produto.
2. **Gradiente, vidro, neon e sombra colorida.** A profundidade é borda.
3. **Tipografia de display.** Densidade vence impacto.
4. **Cor definida só num tema.** Todo token existe nos dois.
5. **Animação decorativa.** Se não comunica mudança de estado, não entra.

## Dívida conhecida

Este registro descreve o sistema **como ele deve ser**. A base atual não o cumpre
inteiro, e os itens abaixo são medidos, não impressão.

**1. Contraste dos acentos no tema claro.** Ver a tabela acima. Afeta todo o
painel, não uma tela. O caso mais grave é o **botão primário**: branco sobre o
verde dá **2.28:1**, e é a ação principal de toda tela.

**A correção já existe dentro do sistema.** No tema escuro,
`--color-primary-fg` é `13 17 23`, que dá **8.31:1** sobre o mesmo verde. O verde
é idêntico nos dois temas; o claro trocou o par por branco sem que ninguém
medisse. Tornar `--color-primary-fg` invariante resolve, e é uma linha.

**2. Falta um par legível para a ação destrutiva.** Branco sobre `--color-danger`
dá **3.76:1**. `17 24 39` sobre o mesmo vermelho dá **4.71:1**. O sistema não tem
token para isso; o protótipo de `project-deploy-channel` propõe
`--color-on-danger` e o marca como proposto, não como existente.

**3. Aderência a token e grade.** O `verify:artifact` mede **38% de aderência** e
**42 espaçamentos fora da grade de 4px** no painel. Item P6 em
`.aioson/context/remediation-play-online-vps.md`.

Os itens 1 e 2 são **decisão do @product com o @dev**, porque mudam a aparência
de todo o produto. Este registro não os aplica: registra a medição, o par que
funciona, e onde ele já está provado. Superfície nova nasce conforme a regra de
contraste acima mesmo antes de os tokens mudarem, usando `--color-fg` e
`--color-secondary` para texto.
