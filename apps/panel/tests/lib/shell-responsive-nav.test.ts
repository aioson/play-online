import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SIDEBAR_CURRENT_CLASS,
  SIDEBAR_GROUP_TITLE_CLASS,
  SIDEBAR_LINK_CLASS,
  SIDEBAR_LIST_CLASS,
  SIDEBAR_NAV_CLASS,
} from '../../components/features/Sidebar.js';

// play-vivo — CAP-pv-runs-screen, AC-pv-43.
//
// A 360 px a casca se recompõe: a barra lateral vira faixa horizontal com
// quebra, o conteúdo desce para baixo dela com 16 px de respiro, nada empurra
// a tela para a rolagem horizontal e todo item da navegação mede 44 px. O
// corte é 900 px, o mesmo do protótipo e da gaveta (`max-width: 899px` no CSS).

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const BELOW = 'max-[899px]:';

function classes(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}

describe('the sidebar becomes a strip below 900 px (AC-pv-43)', () => {
  it('keeps the desktop column and turns into a wrapping row below 900 px', () => {
    const nav = classes(SIDEBAR_NAV_CLASS);
    expect(nav).toEqual(expect.arrayContaining(['flex', 'w-56', 'flex-col', 'border-r']));
    expect(nav).toEqual(
      expect.arrayContaining([`${BELOW}w-auto`, `${BELOW}border-r-0`, `${BELOW}border-b`]),
    );

    const list = classes(SIDEBAR_LIST_CLASS);
    expect(list).toEqual(
      expect.arrayContaining([`${BELOW}flex`, `${BELOW}flex-wrap`, `${BELOW}space-y-0`]),
    );
  });

  it('gives every navigation item a 44 px touch target below 900 px', () => {
    // min-h-11 = 2.75rem = 44 px.
    expect(classes(SIDEBAR_LINK_CLASS)).toContain(`${BELOW}min-h-11`);
  });

  it('hides the group title in the strip, as the prototype does', () => {
    expect(classes(SIDEBAR_GROUP_TITLE_CLASS)).toContain(`${BELOW}hidden`);
  });

  it('moves the current-section marker under the item instead of beside it', () => {
    const current = classes(SIDEBAR_CURRENT_CLASS);
    // Desktop: the 2 px bar on the left edge.
    expect(current).toEqual(expect.arrayContaining(['before:left-0', 'before:w-0.5']));
    // Strip: an underline across the item.
    expect(current).toEqual(
      expect.arrayContaining([
        `${BELOW}before:top-auto`,
        `${BELOW}before:h-0.5`,
        `${BELOW}before:w-auto`,
      ]),
    );
  });

  it('renders the exported classes, not a copy that could drift', () => {
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'), 'utf8');
    for (const name of [
      'SIDEBAR_NAV_CLASS',
      'SIDEBAR_LIST_CLASS',
      'SIDEBAR_GROUP_TITLE_CLASS',
      'SIDEBAR_LINK_CLASS',
      'SIDEBAR_CURRENT_CLASS',
    ]) {
      expect(source.split(name).length - 1, `${name} is declared and used`).toBeGreaterThanOrEqual(2);
    }
    expect(source).toContain('<nav className={SIDEBAR_NAV_CLASS}');
    expect(source).toContain('<ul className={SIDEBAR_LIST_CLASS}>');
  });
});

describe('the shell stacks into one column below 900 px (AC-pv-43)', () => {
  const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'ShellLayout.tsx'), 'utf8');

  it('puts the strip above the content below 900 px', () => {
    expect(source).toMatch(/className="flex flex-1 max-\[899px\]:flex-col"/);
  });

  it('pads the content with 16 px and lets it shrink so nothing scrolls sideways', () => {
    const main = source.match(/<main className="([^"]+)"/);
    expect(main).not.toBeNull();
    const mainClasses = classes(main?.[1] ?? '');
    // p-4 = 16 px; min-w-0 lets the flex item shrink below its content width.
    expect(mainClasses).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', `${BELOW}p-4`]));
  });
});
