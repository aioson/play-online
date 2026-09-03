import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SKINS, THEMES, type SkinId, type Theme } from '../../lib/skins.js';

// CAP-pp-contrast-floor — AC-pp-06 e AC-pp-07, com RULE-pp-02.
//
// A dívida que abriu esta feature era de contraste, e estava nos elementos mais
// usados: o botão primário media 2,30:1 e o texto de metadados 2,33:1, em 143
// usos espalhados por 39 arquivos. Um piso por tela não teria segurado — a
// próxima pele traria a dívida de volta. Aqui o piso é do contrato: dezesseis
// combinações, medidas pela mesma fórmula da WCAG 2 que o protótipo aplica em
// `tokens.medir-contraste`, e uma pele nova que reprove não entra.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const GLOBALS = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');

const TEXT_FLOOR = 4.5;
const RING_FLOOR = 3;

/**
 * O piso dos pares com transparência.
 *
 * AC-pp-06 mede "texto sobre fundo e texto sobre card", e a tabela de contraste
 * do protótipo declara a mesma fronteira: "pares com transparência, como as
 * linhas, não entram". Medir hover e pares com transparência nas dezesseis
 * combinações é questão aberta do PRD — não bloqueante, com dono em @refiner ou
 * @qa. Estes pares existem nas telas de verdade: o painel pinta
 * `bg-danger/5 text-danger` e `bg-primary/10 text-primary-ink`. Então ficam
 * medidos aqui, no piso que as paletas aprovadas de fato alcançam, para uma
 * regressão falhar mesmo enquanto a decisão de subir o piso pertence a outra
 * pessoa. Hover fica de fora pela mesma fronteira que a evidência aprovada
 * declara.
 */
const WASH_FLOOR = 4.2;

/** As lavagens que o painel pinta em repouso, sem contar as de hover. */
const RESTING_WASHES = [0.05, 0.1] as const;

type RGB = [number, number, number];

function readSlots(skin: SkinId, theme: Theme): (slot: string) => RGB {
  const selector = `[data-skin='${skin}'][data-theme='${theme}']`;
  const at = GLOBALS.indexOf(selector);
  if (at < 0) throw new Error(`${selector} is not declared in globals.css`);
  const open = GLOBALS.indexOf('{', at);
  const body = GLOBALS.slice(open + 1, GLOBALS.indexOf('}', open)).replace(/\/\*[\s\S]*?\*\//g, '');
  const slots = Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(\d+\s+\d+\s+\d+);/g)].map(([, slot, value]) => [
      slot as string,
      (value ?? '').trim().split(/\s+/).map(Number) as RGB,
    ]),
  );

  return (slot) => {
    const value = slots[slot];
    if (!value) throw new Error(`--${slot} is not defined in ${skin}/${theme}`);
    return value;
  };
}

function relativeLuminance([r, g, b]: RGB) {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(ink: RGB, ground: RGB) {
  const [lighter, darker] = [relativeLuminance(ink), relativeLuminance(ground)].sort(
    (a, b) => b - a,
  ) as [number, number];
  // Duas casas, como o protótipo mede e como os testes irmãos do painel já
  // arredondam: um par que sai em 4,4999 não é uma reprovação diferente de 4,50.
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/** Uma cor com alfa composta sobre o fundo em que ela de fato aparece. */
function over(ink: RGB, ground: RGB, alpha: number): RGB {
  return ink.map((channel, index) => channel * alpha + (ground[index] ?? 0) * (1 - alpha)) as RGB;
}

/**
 * Os pares sólidos que o painel pinta, nomeados pelo utilitário que os produz.
 *
 * Não é a matriz inteira de slot contra slot: é o que as telas usam, porque um
 * piso medido sobre pares que ninguém renderiza não protege ninguém.
 */
function solidPairs(slot: (name: string) => RGB): Array<[string, RGB, RGB]> {
  // Os três degraus de texto caem em qualquer superfície: `text-muted` sobre
  // `bg-subtle` é a pastilha do app, `text-fg` sobre `bg-subtle` é o bloco de
  // código, `text-secondary` sobre `bg-card-hover` é a linha em hover.
  const surfaces: Array<[string, RGB]> = [
    ['bg-bg', slot('tinta')],
    ['bg-card', slot('superficie')],
    ['bg-card-hover', slot('superficie-2')],
    ['bg-subtle', slot('tinta-2')],
    ['bg-solid', slot('solido')],
  ];

  const ranks: Array<[string, RGB]> = [
    ['text-fg', slot('marfim')],
    ['text-secondary', slot('marfim-2')],
    // `muted` e `label` compartilham a fumaça: é o degrau de apoio, e é ele que
    // media 2,33:1 antes desta feature.
    ['text-muted', slot('fumaca')],
  ];

  // Tinta de estado e o metal que escreve aparecem no chão da página e no card;
  // sobre a própria lavagem eles são medidos em `washPairs`. Cruzar cada tinta
  // com cada superfície mediria pares que nenhuma tela renderiza, e um piso
  // sobre par inexistente não protege ninguém — só empurra a paleta.
  const accents: Array<[string, RGB]> = [
    ['text-success', slot('vivo')],
    ['text-warning', slot('aviso')],
    ['text-danger', slot('perigo')],
    ['text-info', slot('produto')],
    ['text-app-idle', slot('neutro')],
    // O metal que escreve, e nunca o que preenche (RULE-pp-02).
    ['text-primary-ink', slot('foco')],
  ];

  const pairs: Array<[string, RGB, RGB]> = [];
  for (const [groundName, ground] of surfaces) {
    for (const [inkName, ink] of ranks) {
      pairs.push([`${inkName} on ${groundName}`, ink, ground]);
    }
  }
  for (const [groundName, ground] of surfaces.slice(0, 2)) {
    for (const [inkName, ink] of accents) {
      pairs.push([`${inkName} on ${groundName}`, ink, ground]);
    }
  }

  // Preenchimentos sólidos, com a tinta que cada um declara para si.
  pairs.push(['text-primary-fg on bg-primary', slot('sobre-marca'), slot('marca')]);
  pairs.push(['text-danger-fg on bg-danger', slot('sobre-perigo'), slot('perigo')]);

  return pairs;
}

/** Tinta sobre a própria lavagem, que é como o painel pinta callout e chip. */
function washPairs(slot: (name: string) => RGB): Array<[string, RGB, RGB]> {
  const card = slot('superficie');
  const tinted: Array<[string, RGB, RGB]> = [
    ['text-success', slot('vivo'), slot('vivo')],
    ['text-warning', slot('aviso'), slot('aviso')],
    ['text-danger', slot('perigo'), slot('perigo')],
    ['text-info', slot('produto'), slot('produto')],
    ['text-primary-ink', slot('foco'), slot('marca')],
  ];

  return tinted.flatMap(([name, ink, wash]) =>
    RESTING_WASHES.map(
      (alpha) =>
        [`${name} on ${Math.round(alpha * 100)}% wash over bg-card`, ink, over(wash, card, alpha)] as [
          string,
          RGB,
          RGB,
        ],
    ),
  );
}

const report = (pairs: Array<[string, RGB, RGB]>, floor: number) =>
  pairs
    .map(([name, ink, ground]) => [name, contrastRatio(ink, ground)] as const)
    .filter(([, ratio]) => ratio < floor)
    .map(([name, ratio]) => `${name}: ${ratio.toFixed(2)}:1`);

describe('the contrast floor of every delivered skin (AC-pp-06)', () => {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      it(`clears ${TEXT_FLOOR}:1 on every solid text pair of ${skin.id}/${theme}`, () => {
        expect(report(solidPairs(readSlots(skin.id, theme)), TEXT_FLOOR)).toEqual([]);
      });

      it(`holds the measured floor on the tinted washes of ${skin.id}/${theme}`, () => {
        expect(report(washPairs(readSlots(skin.id, theme)), WASH_FLOOR)).toEqual([]);
      });
    }
  }
});

describe('the focus ring is its own slot and holds its floor (AC-pp-07, RULE-pp-02)', () => {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      it(`clears ${RING_FLOOR}:1 over every surface of ${skin.id}/${theme}`, () => {
        const slot = readSlots(skin.id, theme);
        const ring = slot('foco');
        const failures = (['tinta', 'superficie', 'superficie-2', 'solido'] as const)
          .map((surface) => [surface, contrastRatio(ring, slot(surface))] as const)
          .filter(([, ratio]) => ratio < RING_FLOOR)
          .map(([surface, ratio]) => `--foco over --${surface}: ${ratio.toFixed(2)}:1`);

        expect(failures).toEqual([]);
      });
    }
  }

  it('never lets a thin marker borrow the brand slot', () => {
    // O anel, o `accent-color` e todo marcador de até dois pixels usam --foco.
    // Numa pele em que --foco e --marca coincidem a regra não custa nada; nas
    // que divergem — por medição, Legado no claro, Aurora e Solar — ela é o que
    // separa um marcador legível de um invisível. A Solar no claro é o caso
    // extremo: a marca amarela como texto media 1,89:1 sobre o card.
    const diverging = SKINS.flatMap((skin) =>
      THEMES.filter((theme) => {
        const slot = readSlots(skin.id, theme);
        return slot('foco').join(' ') !== slot('marca').join(' ');
      }).map((theme) => `${skin.id}/${theme}`),
    );
    expect(diverging.length, 'no skin separates --foco from --marca any more').toBeGreaterThan(0);

    const panel = [
      readFileSync(join(PANEL_ROOT, 'components', 'ui', 'button.tsx'), 'utf8'),
      GLOBALS,
    ].join('\n');
    expect(panel).toContain('ring-focus');
    expect(panel).toContain('outline: 2px solid rgb(var(--foco))');
    expect(panel, 'the focus ring must never be painted in the brand slot').not.toMatch(
      /focus-visible:ring-primary\b|outline:\s*[^;]*var\(--marca\)/,
    );
  });
});
