import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COLOR_UTILITY_SLOTS,
  SKINS,
  THEMES,
  TRANSLUCENT_SLOTS,
  type SkinId,
  type Theme,
} from '../../lib/skins.js';

// CAP-pp-slot-contract, CAP-pp-skin-catalog, CAP-pp-skin-legacy — AC-pp-01,
// AC-pp-05 e AC-pp-10, com RULE-pp-03, RULE-pp-07 e RULE-pp-08.
//
// O contrato de slots só é contrato se for medido. Um slot que existe num tema
// só, um utilitário que aponta para um slot que a pele não declara, ou uma cor
// literal que volta a uma tela: nenhum dos três aparece num typecheck nem num
// build, e todos os três desfazem a feature em silêncio.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const GLOBALS = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');

/** Todo slot que o contrato declara, na ordem em que o cabeçalho os lista. */
const CONTRACT_SLOTS = [
  'tinta',
  'tinta-2',
  'superficie',
  'superficie-2',
  'solido',
  'marfim',
  'marfim-2',
  'fumaca',
  'linha',
  'linha-2',
  'marca',
  'sobre-marca',
  'produto',
  'vivo',
  'aviso',
  'perigo',
  'sobre-perigo',
  'neutro',
  'foco',
  'sombra',
] as const;

const SHAPE_SLOTS = ['r-sm', 'r-md', 'r-lg'] as const;
const VOICE_SLOTS = ['voz-estrutura', 'voz-titulo', 'voz-humana', 'voz-maquina'] as const;

export function readSkinBlock(skin: SkinId, theme: Theme): Record<string, string> {
  const selector = `[data-skin='${skin}'][data-theme='${theme}']`;
  const at = GLOBALS.indexOf(selector);
  if (at < 0) throw new Error(`${selector} is not declared in globals.css`);
  const open = GLOBALS.indexOf('{', at);
  // Cada bloco abre com o comentário que explica a pele, e um comentário tem
  // dois-pontos e nenhum ponto e vírgula: lido como declaração, ele engoliria
  // o primeiro slot de verdade.
  const body = GLOBALS.slice(open + 1, GLOBALS.indexOf('}', open)).replace(/\/\*[\s\S]*?\*\//g, '');
  const declarations = Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, slot, value]) => [
      slot as string,
      (value ?? '').trim(),
    ]),
  );
  // `color-scheme` não é slot: é a declaração que diz ao navegador em que
  // polaridade pintar o chrome dele. Entra na mesma leitura porque um bloco
  // sem ela devolve barra de rolagem e campo nativo do tema errado.
  const scheme = body.match(/\bcolor-scheme:\s*([^;]+);/);
  if (scheme?.[1]) declarations['color-scheme'] = scheme[1].trim();
  return declarations;
}

describe('every skin declares the whole contract, in both themes (AC-pp-05, RULE-pp-03)', () => {
  it('registers eight skins, three classic and four bold besides the signature', () => {
    expect(SKINS).toHaveLength(8);
    expect(SKINS.filter((skin) => skin.group === 'signature').map((skin) => skin.id)).toEqual([
      'aioson',
    ]);
    expect(SKINS.filter((skin) => skin.group === 'classic').map((skin) => skin.id)).toEqual([
      'grafite',
      'papel',
      'legado',
    ]);
    expect(SKINS.filter((skin) => skin.group === 'bold').map((skin) => skin.id)).toEqual([
      'forja',
      'aurora',
      'cobalto',
      'solar',
    ]);
  });

  it('leaves no slot without a value in any delivered combination', () => {
    for (const skin of SKINS) {
      for (const theme of THEMES) {
        const block = readSkinBlock(skin.id, theme);
        for (const slot of [...CONTRACT_SLOTS, ...SHAPE_SLOTS, ...VOICE_SLOTS]) {
          expect(block[slot], `--${slot} is missing from ${skin.id}/${theme}`).toBeTruthy();
        }
        expect(block['color-scheme'], `${skin.id}/${theme} declares no colour-scheme`).toBe(theme);
      }
    }
  });

  it('keeps every colour slot as an RGB triple, so the alpha modifiers survive', () => {
    for (const skin of SKINS) {
      for (const theme of THEMES) {
        const block = readSkinBlock(skin.id, theme);
        for (const slot of CONTRACT_SLOTS) {
          expect(block[slot], `--${slot} in ${skin.id}/${theme}`).toMatch(/^\d+ \d+ \d+$/);
        }
      }
    }
  });

  it('gives the three translucent slots the alpha the DNA declares for them', () => {
    for (const skin of SKINS) {
      for (const theme of THEMES) {
        const block = readSkinBlock(skin.id, theme);
        for (const slot of TRANSLUCENT_SLOTS) {
          const alpha = Number(block[`${slot}-a`]);
          expect(alpha, `--${slot}-a in ${skin.id}/${theme}`).toBeGreaterThan(0);
          expect(alpha).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('points every Tailwind colour utility at a slot the contract declares', () => {
    for (const [utility, slot] of Object.entries(COLOR_UTILITY_SLOTS)) {
      expect(CONTRACT_SLOTS as readonly string[], `${utility} maps outside the contract`).toContain(
        slot,
      );
    }
    // O `--foco` é slot próprio e nunca o da marca: uma marca clara passa como
    // preenchimento com texto escuro e reprova como marcador de dois pixels
    // (RULE-pp-02).
    expect(COLOR_UTILITY_SLOTS.focus).toBe('foco');
    expect(COLOR_UTILITY_SLOTS.primary).toBe('marca');
    expect(COLOR_UTILITY_SLOTS['primary-ink']).toBe('foco');
  });
});

describe('the lifecycle of an app stays readable in every skin (AC-pp-09)', () => {
  // Os estados que o painel de fato renderiza, lidos dos dois componentes que
  // os pintam. `installing` e `uninstalling` compartilham o âmbar que pulsa de
  // propósito e desde antes desta feature: quem os separa é o rótulo, e RULE-pp-01
  // proíbe a pele de mexer nisso.
  const STATUS_UTILITIES = {
    running: 'app-running',
    installing: 'install-pending',
    uninstalling: 'install-pending',
    stopped: 'app-idle',
    error: 'danger',
  } as const;

  it('paints each status from a slot the contract declares', () => {
    for (const [status, utility] of Object.entries(STATUS_UTILITIES)) {
      const slot = COLOR_UTILITY_SLOTS[utility as keyof typeof COLOR_UTILITY_SLOTS];
      expect(slot, `${status} paints from outside the contract`).toBeTruthy();
      expect(CONTRACT_SLOTS as readonly string[]).toContain(slot);
    }
  });

  it('keeps the distinct statuses on distinct values, in all sixteen combinations', () => {
    const distinct = ['running', 'installing', 'stopped', 'error'] as const;

    for (const skin of SKINS) {
      for (const theme of THEMES) {
        const block = readSkinBlock(skin.id, theme);
        const values = distinct.map((status) => {
          const utility = STATUS_UTILITIES[status];
          return block[COLOR_UTILITY_SLOTS[utility as keyof typeof COLOR_UTILITY_SLOTS]] as string;
        });
        expect(new Set(values).size, `${skin.id}/${theme} collapses two lifecycle states`).toBe(
          distinct.length,
        );
      }
    }
  });

  it('still reads the same status map out of the components that paint it', () => {
    // Se um componente renomear um estado ou trocar o utilitário, o mapa acima
    // vira ficção e este arquivo passa a medir o que ninguém pinta.
    for (const file of ['AppStatusCard.tsx', 'AppLauncherTile.tsx']) {
      const source = readFileSync(join(PANEL_ROOT, 'components', 'features', file), 'utf8');
      for (const [status, utility] of Object.entries(STATUS_UTILITIES)) {
        expect(source, `${file} no longer paints ${status} from ${utility}`).toMatch(
          new RegExp(`${status}:\\s*(\\{[^}]*)?'[^']*bg-${utility}\\b`),
        );
      }
    }
  });
});

describe('the Legado skin preserves the panel it replaces (AC-pp-10, RULE-pp-08)', () => {
  // Os valores do `globals.css` anterior à migração, transcritos uma vez para
  // que a comparação seja contra um registro e não contra a memória. Cada
  // divergência abaixo é nomeada com a razão dela; uma que apareça sem razão
  // falha aqui.
  const BEFORE: Record<'dark' | 'light', Record<string, string>> = {
    light: {
      tinta: '243 245 248',
      'tinta-2': '234 236 240',
      superficie: '255 255 255',
      'superficie-2': '238 241 245',
      solido: '255 255 255',
      marfim: '17 24 39',
      'marfim-2': '75 85 99',
      fumaca: '156 163 175',
      linha: '221 226 234',
      'linha-2': '176 185 198',
      marca: '34 197 94',
      'sobre-marca': '255 255 255',
    },
    dark: {
      tinta: '13 17 23',
      'tinta-2': '10 14 19',
      superficie: '22 27 34',
      'superficie-2': '28 34 48',
      solido: '31 41 55',
      marfim: '230 237 243',
      'marfim-2': '139 148 158',
      fumaca: '77 85 98',
      linha: '33 38 45',
      'linha-2': '61 68 77',
      marca: '34 197 94',
      'sobre-marca': '13 17 23',
    },
  };

  /**
   * As divergências aceitas, cada uma com a medição que a exige.
   *
   * O PRD (AC-pp-10, RULE-pp-08) conta cinco pares slot×tema. Três são os que
   * F9 já nomeava: o texto sobre a marca no claro e a fumaça nos dois temas.
   * Os outros dois decorrem do piso de contraste (AC-pp-06/07), que prevalece
   * sobre F9 neste ponto — `marca` no claro, porque o painel tinha quatro
   * postos de texto e três degraus de escrita e um verde que preenche
   * legivelmente não escreve legivelmente; e `marfim-2` no escuro, em cascata
   * da própria correção da fumaça.
   *
   * Estão enumeradas aqui para a promessa de reversibilidade ser verificável e
   * não asseverada: a igualdade de conjunto abaixo falha tanto por divergência
   * a mais quanto por correção enumerada que não aconteça.
   */
  const CORRECTIONS: Record<'dark' | 'light', Record<string, string>> = {
    light: {
      'sobre-marca': 'o texto sobre a marca media 2,30:1 em branco e passa à tinta do painel',
      fumaca: 'a fumaça media 2,33:1 sobre o card e sobe para o degrau legível',
      marca: 'o verde se divide por papel: --marca preenche, --produto e --vivo escrevem',
    },
    dark: {
      fumaca: 'a fumaça media 2,3:1 e herda o valor que era do texto secundário',
      'marfim-2': 'o texto secundário sobe um degrau porque a fumaça tomou o valor dele',
    },
  };

  for (const theme of ['dark', 'light'] as const) {
    it(`keeps every mapped slot of the ${theme} theme, correcting only what was measured`, () => {
      const block = readSkinBlock('legado', theme);
      const diverged: string[] = [];

      for (const [slot, before] of Object.entries(BEFORE[theme])) {
        if (block[slot] !== before) diverged.push(slot);
      }

      expect(diverged.sort()).toEqual(Object.keys(CORRECTIONS[theme]).sort());
      for (const slot of diverged) {
        expect(CORRECTIONS[theme][slot], `${slot} diverges without a recorded reason`).toBeTruthy();
      }
    });
  }
});

describe('the material states stay legible in every skin (AC-pp-27)', () => {
  // Os estados que o protótipo renderiza e que a troca de pele preserva:
  // publicação em andamento, lista de apps sem nenhum app, canal em dia, falha
  // de deploy e login bloqueado. Cada um é uma superfície do painel, e o que
  // garante que ela sobreviva a qualquer pele é pintar só do contrato — os
  // pares que ela usa então já estão medidos em `skin-contrast.test.ts` nas
  // dezesseis combinações.
  const SURFACES: Array<[string, string]> = [
    ['empty', 'app/(panel)/apps/page.tsx'],
    ['loading and error of the delivery channel', 'components/features/DeployChannelCard.tsx'],
    ['error of the deploy section', 'components/features/DeploySection.tsx'],
    ['permission-denied on the login', 'components/features/AuthForm.tsx'],
    ['the empty state primitive', 'components/features/EmptyState.tsx'],
  ];

  const LITERAL_STYLE_COLOUR =
    /(?:text|bg|border|ring|fill|stroke|from|to|via|divide|placeholder|accent|caret|outline|decoration|shadow)-\[[^\]]*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/g;

  for (const [state, file] of SURFACES) {
    it(`paints the ${state} surface from the contract only`, () => {
      const source = readFileSync(join(PANEL_ROOT, ...file.split('/')), 'utf8');
      expect([...source.matchAll(LITERAL_STYLE_COLOUR)].map(([m]) => m)).toEqual([]);

      const utilities = [
        ...source.matchAll(
          /(?:text|bg|border|ring|divide|placeholder|accent|caret|decoration)-([a-z][\w-]*?)(?:\/\d+)?(?=["'`\s])/g,
        ),
      ]
        .map(([, name]) => name as string)
        // Utilitários de forma e de estrutura do Tailwind partilham o prefixo
        // `text-`/`border-` e não carregam cor nenhuma.
        .filter((name) => !/^(xs|sm|base|lg|xl|\d?xl|left|right|center|justify|transparent|current|inherit|dashed|solid|none|t|b|l|r|x|y|\[.*)$/.test(name));

      const outside = [...new Set(utilities)].filter(
        (name) => !(name in COLOR_UTILITY_SLOTS),
      );
      expect(outside, `${file} paints from outside the slot contract`).toEqual([]);
    });
  }
});

describe('no literal colour survives outside the skin blocks (AC-pp-01, RULE-pp-07)', () => {
  /**
   * A lista nomeada de exceções.
   *
   * O preto do GitHub é marca de terceiro e não pertence a nenhuma pele. O
   * branco do QR é dado, não estilo: um leitor de código precisa da zona clara
   * para decodificar, e tingi-la pela pele quebraria a leitura.
   */
  const EXCEPTIONS: Record<string, string> = {
    'components/features/GitHubConnectButton.tsx': 'o preto de marca do GitHub',
    'components/features/TwoFactorCard.tsx': 'a zona clara que o leitor de QR exige',
  };

  const LITERAL_COLOUR =
    /(?:text|bg|border|ring|fill|stroke|from|to|via|divide|placeholder|accent|caret|outline|decoration|shadow)-\[[^\]]*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()|\b(?:text|bg|border|ring|fill|stroke|divide|placeholder|accent|caret|outline|decoration)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?\b/g;

  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return walk(full);
      return full.endsWith('.tsx') || full.endsWith('.ts') ? [full] : [];
    });

  it('finds no style colour written by hand in app/ or components/', () => {
    const offenders: string[] = [];

    for (const file of [...walk(join(PANEL_ROOT, 'app')), ...walk(join(PANEL_ROOT, 'components'))]) {
      const relative = file.slice(PANEL_ROOT.length + 1).replaceAll('\\', '/');
      if (EXCEPTIONS[relative]) continue;
      for (const [literal] of readFileSync(file, 'utf8').matchAll(LITERAL_COLOUR)) {
        offenders.push(`${relative}: ${literal}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('keeps the exception list honest: every entry still carries a literal', () => {
    for (const [relative, reason] of Object.entries(EXCEPTIONS)) {
      const source = readFileSync(join(PANEL_ROOT, ...relative.split('/')), 'utf8');
      expect(
        [...source.matchAll(LITERAL_COLOUR)].length,
        `${relative} no longer needs its exception (${reason})`,
      ).toBeGreaterThan(0);
    }
  });
});
