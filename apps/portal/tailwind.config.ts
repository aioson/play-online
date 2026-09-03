import type { Config } from 'tailwindcss';
import { COLOR_UTILITY_SLOTS, TRANSLUCENT_SLOTS } from '../panel/lib/skins.js';

// CAP-pp-portal-skin — o portal usa o mesmo mapa de utilitários do painel,
// apontando para os mesmos slots. A diferença é o que `app/globals.css`
// preenche: aqui só a pele Aioson, sem `data-skin` e sem seletor, porque o
// portal é a marca e não a preferência de quem opera (RULE-pp-06).

type TranslucentSlot = (typeof TRANSLUCENT_SLOTS)[number];

const isTranslucent = (slot: string): slot is TranslucentSlot =>
  (TRANSLUCENT_SLOTS as readonly string[]).includes(slot);

function slotColor(slot: string): string {
  const alpha = isTranslucent(slot) ? `calc(var(--${slot}-a) * <alpha-value>)` : '<alpha-value>';
  return `rgb(var(--${slot}) / ${alpha})`;
}

const colors = Object.fromEntries(
  Object.entries(COLOR_UTILITY_SLOTS).map(([utility, slot]) => [utility, slotColor(slot)]),
);

const shadow = (layers: string) => layers.replaceAll('%c', 'rgb(var(--sombra) / var(--sombra-a))');

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: 'var(--voz-estrutura)',
        display: 'var(--voz-titulo)',
        humane: 'var(--voz-humana)',
        mono: 'var(--voz-maquina)',
      },
      colors,
      borderRadius: {
        sm: 'var(--r-sm)',
        DEFAULT: 'var(--r-md)',
        md: 'var(--r-md)',
        lg: 'var(--r-lg)',
        xl: 'calc(var(--r-lg) + 4px)',
        '2xl': 'calc(var(--r-lg) + 10px)',
      },
      boxShadow: {
        sm: shadow('0 1px 2px 0 %c'),
        DEFAULT: shadow('0 1px 3px 0 %c, 0 1px 2px -1px %c'),
        md: shadow('0 4px 6px -1px %c, 0 2px 4px -2px %c'),
        lg: shadow('0 10px 15px -3px %c, 0 4px 6px -4px %c'),
        modal: shadow('0 24px 48px %c'),
      },
    },
  },
} satisfies Config;
