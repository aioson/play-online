---
kind: identity
scope: brand
slug: project
source: intent
generated_by: reference-identity-extract
generated_at: 2026-09-03
confidence: high
theme: dark
register: material
base_unit: 4px
---

# Identidade visual — AIOSON Play Online

Este registro persiste o **Design-DNA v1 "Tinta & Ouro"**, o sistema que o dono
fixou por escrito em 2026-09-03 para todo o ecossistema AIOSON, na calibração
medida pela pele Aioson da exploração `play-online-skins`.

Ele substitui o registro anterior, que persistia o `aioson-play-os-ui` (navy e
verde). Aquele sistema não desapareceu: virou a pele **Legado**, com o contraste
corrigido, para a migração ser reversível. Um registro de identidade descreve a
autoridade, e a autoridade mudou.

`source: intent` porque o sistema foi originado pelo ecossistema, não extraído de
imagens de referência de terceiros. Nenhuma imagem foi inspecionada para escrever
este arquivo.

## Design pillars

1. **A moldura é o produto, e a moldura tem dono.** O painel instala, roda e
   orquestra apps de terceiros. A identidade mora no shell; o app instalado herda
   token para parecer nativo. Ressalva medida em 2026-09-03: essa herança é
   intenção, não código. Nenhuma injeção de token em app instalado existe em
   `apps/core/src`. Quem escrever essa feature parte daqui, não de um contrato
   que já existisse.
2. **Um metal por contexto.** Toda cor carrega um dono. Ouro é da marca, da ação
   primária e do gate, porque gate é decisão humana. Cobre é do Play, o metal da
   forja. Patina é o verde de tudo que está vivo. Cor sem dono não entra.
3. **Densidade antes de impacto, precisão como acabamento.** Nenhuma tela aqui é
   vitrine. O eixo premium é exatidão: slot no lugar de literal, ritmo na grade,
   todo estado alcançável marcado, contraste medido. Ornamento não compra nada.
4. **Tinta é o chão, porcelana é a alternativa.** O produto abre em tinta, como o
   aioson.com e o Play do computador. A porcelana fica a um clique e é igualmente
   completa: nenhum token existe em um tema só.

## Palette

Nomes de slot são o contrato. O consumidor referencia o slot, nunca o hex. Os
valores abaixo são a pele Aioson, que é o DNA aplicado ao painel; as outras sete
peles preenchem os mesmos slots com outros valores.

| Papel | Slot | Tinta (padrão) | Porcelana |
|---|---|---|---|
| Fundo da página | `--tinta` | `#0B0A08` | `#F1EDE3` |
| Fundo alternado | `--tinta-2` | `#0F0D0A` | `#E9E4D6` |
| Card | `--superficie` | `#161310` | `#F9F6EE` |
| Superfície elevada | `--superficie-2` | `#1D1914` | `#FFFDF7` |
| Menus e modais | `--solido` | `#242019` | `#FFFDF7` |
| Texto principal | `--marfim` | `#F5F1E8` | `#1C1710` |
| Texto secundário | `--marfim-2` | `#CDC5B4` | `#4C4436` |
| Apoio e metadados | `--fumaca` | `#8F8674` | `#6F6555` |
| Borda | `--linha` | `rgba(224,203,163,.14)` | `rgba(92,74,44,.14)` |
| Borda forte | `--linha-2` | `rgba(233,214,177,.28)` | `rgba(92,74,44,.26)` |

Materiais e semântica:

| Papel | Slot | Tinta | Porcelana |
|---|---|---|---|
| Marca, ação primária, gate (ouro) | `--marca` | `#E8BA52` | `#8A6512` |
| Texto sobre a marca | `--sobre-marca` | `#1C1710` | `#FFFDF7` |
| Metal do produto Play (cobre) | `--produto` | `#D8895B` | `#A2582F` |
| Rodando e sucesso (patina) | `--vivo` | `#6EC6A2` | `#177A58` |
| Aviso | `--aviso` | `#D8895B` | `#A2582F` |
| Erro e destrutivo | `--perigo` | `#F07070` | `#BF3D47` |
| Texto sobre perigo | `--sobre-perigo` | `#1C1710` | `#FFFDF7` |
| Rascunho e parado (prata) | `--neutro` | `#B3C2D6` | `#5C6D80` |
| Anel de foco e marcador fino | `--foco` | `#E8BA52` | `#8A6512` |
| Cor da sombra | `--sombra` | `rgba(0,0,0,.35)` | `rgba(60,40,10,.12)` |

Aliases do DNA que sobrevivem no código da pele Aioson: `--ouro` para `--marca`,
`--cobre` para `--produto`, `--patina` para `--vivo`, `--prata` para `--neutro`.

Duas calibrações divergem do pacote original do DNA, por medição: a fumaça em
porcelana é `#6F6555` porque o `#7D7362` do pacote mede 3,99:1 sobre a tinta
clara, e o perigo em tinta é `#F07070` porque o `#E25D5D` mede 4,4:1 sobre a
superfície.

**`--foco` é um slot próprio, nunca `--marca`.** Uma marca clara serve como
preenchimento com texto escuro e reprova como marcador de dois pixels. O anel de
foco, o `accent-color` e qualquer marcador fino usam `--foco`, que em tema claro
é a versão escura do metal.

Piso de contraste: 4,5:1 em todo par texto sobre fundo e texto sobre card, 3:1
em `--foco` sobre `--superficie`, medido nos dois temas.

## Typography

Três vozes, e cada uma tem assunto próprio.

| Voz | Slot | Pilha | Assunto |
|---|---|---|---|
| Estrutura | `--voz-estrutura` | `Inter, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif` | Títulos, navegação, corpo. A voz neutra. |
| Título | `--voz-titulo` | igual à estrutura, salvo quando a pele separa | Cabeçalhos de página e card. |
| Intenção humana | `--voz-humana` | `Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", serif` | Itálico, sempre curto, no metal do contexto. Marca o momento em que uma pessoa decide. |
| Máquina | `--voz-maquina` | `"JetBrains Mono", "Cascadia Code", Consolas, monospace` | Eyebrow, chip, versão, hash, horário, evidência. |

A máquina nunca fala em serif e a intenção nunca fala em mono.

Escala, em rem sobre 16px, razão apertada porque a superfície é de operação:
página 24px/600, seção 18px/600, card 16px/600, corpo 14px/1.55, apoio 13px,
meta e eyebrow 11px com `letter-spacing` de .08em em caixa alta. Nada de
`clamp()` fluido dentro do chrome do app.

Entrega: `next/font` auto-hospedado, `preload` verdadeiro só nas faces da pele
padrão. Uma face nomeada sem entrega renderiza o padrão do sistema operacional,
o que é pior do que não nomear.

## Spacing & layout

Base de 4px. Escala 4, 8, 12, 16, 20, 24, 32, 40, 56. Padding de card 14px a
16px; espaço entre cards 12px a 16px; conteúdo com padding de 24px no desktop e
16px abaixo de 900px.

Shell de três regiões: barra do topo com 56px de altura, navegação lateral de
216px, conteúdo em coluna única com largura máxima de leitura de 74ch para
prosa. Abaixo de 900px a navegação vira faixa horizontal com quebra de linha, e
os alvos de toque medem 44px. Grade de apps com `auto-fill` e mínimo de 210px.

## Radius & depth

Escada de raio em três degraus: `--r-sm` 6px para controle, `--r-md` 10px para
card, `--r-lg` 14px para modal. Uma pele pode reescrever a escada inteira, e
duas reescrevem: Papel quase reto, Cobalto em pílula.

**Uma estratégia de profundidade: borda.** Toda separação é 1px em `--linha`, e
`--linha-2` marca a borda forte. Sombra existe em exatamente dois lugares, o
modal e o cartão que levanta no hover, sempre em `--sombra`, nunca como
decoração. Não há elevação por camadas nem vidro.

## Motion

Duração de 150ms a 250ms, `ease` padrão do navegador, para retorno de estado:
hover de cartão, troca de aba, entrada de toast. Nada de coreografia de entrada
de página: numa superfície de operação, movimento que não explica estado é
ruído.

Sob `prefers-reduced-motion: reduce` tudo para num quadro visível em vez de
sumir. O estado continua legível: o badge que pulsa fica opaco, o spinner para
com a borda inteira visível.

## Signature moves

1. **Batuta (D-01).** O traço do eyebrow surge do nada e acelera:
   `linear-gradient(90deg, transparent, currentColor)` em 26 por 2px, antes de
   toda rubrica em mono. É a assinatura mais barata e a mais reconhecível.
2. **Pauta (D-02).** Cinco linhas de 1px a cada 8px dividem seções, com o
   compasso de 2px no metal do produto à esquerda. Substitui a régua horizontal
   comum e carrega o metal da rota.
3. **Poeira de ouro (D-04).** Nebulosa no metal da rota com fagulhas de ouro e
   cobre atrás do hero do login. Respira em 8s no escuro, fica estática na
   porcelana e sob movimento reduzido. Nunca um campo de estrelas literal.

## Anti-goals

1. **Nenhum azul estrutural.** Os cinzas são quentes. O único frio da família é a
   prata, e ela é acento, nunca fundo. Isto é o que separa o AIOSON do uniforme
   preto-absoluto com neon do concorrente.
2. **Nenhum ouro para produto, serif para máquina ou mono para intenção.** Ouro é
   da marca e do gate; um produto que toma o ouro apaga a batuta.
3. **Nenhum gradiente de dashboard genérico, parede de cartões iguais, pílula
   decorativa ou brilho colorido sem estado por trás.** Cor sem dono e container
   sem agrupamento semântico são ruído, não sistema.
4. **Nenhuma cor da família proibida na pele de assinatura:** cyan `#00B5FF`,
   violet `#AA56FF`, coral `#FF796D`, amber `#FFB84D`, mint `#55E6B2`. As peles
   ousadas quebram isto de propósito e cada uma declara onde diverge; a Aioson
   não.

## Component structure notes

None — identity-only. Nenhuma imagem de estrutura foi fornecida. A anatomia dos
componentes do painel vive no protótipo da feature
(`.aioson/briefings/painel-peles/prototype.html`) e no código de
`apps/panel/components/`, que continuam sendo a referência de regiões, estados e
interações.

## Provenance

- Autoridade declarada pelo dono por escrito em 2026-09-03, verbatim em
  `.aioson/explorations/play-online-skins/inputs/user-prompts.md`, item 3.
- Sistema de origem: Design-DNA v1 "Tinta & Ouro", `DESIGN-DNA.md`, `tokens.css`
  e `tokens.json`, produzidos pela exploração `aioson-ecosystem-identity`,
  variant-d, no repositório do site.
- Calibração para o painel: pele Aioson da exploração `play-online-skins`,
  run `variant-a`, com as dezesseis combinações de pele e tema medidas por
  contraste no navegador.
- Decisão de adoção: rodada 2 de refinamento do briefing `painel-peles`,
  achados F1, F6 e F13, aceitos pelo dono em 2026-09-03.
- Imagens de referência inspecionadas: nenhuma.
