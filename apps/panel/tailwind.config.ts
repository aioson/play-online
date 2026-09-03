import type { Config } from 'tailwindcss';
import { COLOR_UTILITY_SLOTS, TRANSLUCENT_SLOTS } from './lib/skins.js';

// CAP-pp-slot-contract — o mapa de utilitários aponta para os slots de pele
// declarados em `app/globals.css`, e não mais para uma paleta fixa.
//
// Nenhum nome de classe muda: a migração é troca de valor, não de markup, e é
// isso que mantém os 143 usos dos utilitários espalhados por 39 arquivos
// funcionando sem tocar em nenhuma tela. `data-theme` continua sendo o seletor
// do modo escuro; `data-skin` escolhe o bloco de valores.

type TranslucentSlot = (typeof TRANSLUCENT_SLOTS)[number];

const isTranslucent = (slot: string): slot is TranslucentSlot =>
  (TRANSLUCENT_SLOTS as readonly string[]).includes(slot);

/**
 * O valor de cor de um utilitário.
 *
 * Slot opaco vira `rgb(var(--slot) / <alpha-value>)`, a forma que preserva os
 * modificadores (`bg-primary/10`). Slot com transparência própria multiplica o
 * alfa da pele pelo modificador, então `border-border` sai na transparência
 * que o Design-DNA declara e `border-border/50` sai na metade dela — o que a
 * forma simples não conseguiria, porque sem modificador o Tailwind substitui
 * `<alpha-value>` por 1 e a borda viraria opaca.
 */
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
        // As três vozes do contrato. A pilha de fallback vive no slot, então
        // uma face que não chega degrada para a família declarada em vez de
        // cair no padrão do sistema (AC-pp-11).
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
        // Uma estratégia de profundidade é a borda; a sombra existe em dois
        // lugares, o modal e o cartão que levanta, sempre no slot da pele.
        sm: shadow('0 1px 2px 0 %c'),
        DEFAULT: shadow('0 1px 3px 0 %c, 0 1px 2px -1px %c'),
        md: shadow('0 4px 6px -1px %c, 0 2px 4px -2px %c'),
        lg: shadow('0 10px 15px -3px %c, 0 4px 6px -4px %c'),
        modal: shadow('0 24px 48px %c'),
      },
    },
  },
} satisfies Config;
