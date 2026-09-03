import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { COLOR_UTILITY_SLOTS, type ColorUtility } from '../../lib/skins.js';

// CAP-pdc-migration-notice — AC-pdc-08, with RULE-pdc-03, RULE-pdc-05 and
// RULE-pdc-08. The gate is rendered through React's own server renderer, so
// every assertion lands on the markup the panel ships and not on a stand-in.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

// The copy the gate consumes, mirroring the catalogue entries this unit hands
// to the owner of `i18n/messages/*.json`. A key the component asks for and this
// object does not declare throws below instead of rendering a key path.
const translations = {
  common: { cancel: 'Cancelar' },
  apps: {
    detail: {
      deploy: {
        migration: {
          title: 'Esta entrega exige migrate.',
          body: 'Declarado por {author} no push de {commit}. Publicar em produção roda a migration antes de subir.',
        },
        gate: {
          title: 'Publicar o {app} em produção',
          summary: '{count} entregas, da {from} à {to}.',
          summaryOne: '1 entrega: {commit}.',
          irreversibleTitle: 'Passos irreversíveis nesta publicação',
          stepMigrate: 'altera o schema e não desfaz sozinho',
          stepBuild: 'troca do build servido em {host}',
          statusTitle: 'Estado antes de publicar',
          statusPending: 'entregas pendentes',
          statusMigrations: 'migrations declaradas',
          statusNone: 'nenhuma',
          statusCurrent: 'em produção agora',
          statusNever: 'nunca publicado',
          statusTarget: 'destino',
          backup: 'Fiz o backup do banco e confirmo que ele está íntegro.',
          backupWithDatabase: 'Fiz o backup de {database} e confirmo que ele está íntegro.',
          blockedByBackup: 'Confirme o backup para liberar a publicação.',
          confirm: 'Publicar em produção',
          publishing: 'Publicando em produção…',
        },
      },
    },
  },
};

function interpolate(message: string, values?: Record<string, unknown>) {
  return Object.entries(values ?? {}).reduce(
    (result, [key, value]) => result.replace(`{${key}}`, String(value)),
    message,
  );
}

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, translations);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return interpolate(message, values);
  },
}));

import type { PendingDeployment } from '../../lib/deploy-actions.js';
import type {
  DeployGateFormProps,
  DeployGateModel,
} from '../../components/features/DeployGateDialog.js';

type GateModule = typeof import('../../components/features/DeployGateDialog.js');

let gateModule: GateModule;

beforeAll(async () => {
  // The panel's Vitest config preserves JSX and the UI primitives rely on
  // Next's automatic runtime. Expose React only for this Node renderer.
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  gateModule = await import('../../components/features/DeployGateDialog.js');
});

function delivery(overrides: Partial<PendingDeployment> = {}): PendingDeployment {
  return {
    id: 'delivery-1',
    deliveryId: 'delivery-1',
    commitHash: 'a4f21c9',
    commitMsg: 'Corrige ordenação dos cartões no board',
    commitAuthor: 'Marina',
    branch: 'main',
    requiresMigrate: false,
    artifactUrl: null,
    artifactSha256: null,
    receivedAt: '2026-09-03T10:00:00.000Z',
    ...overrides,
  };
}

const BASELINE = {
  host: 'flow-deck.127-0-0-1.sslip.io',
  lastPublishedCommit: 'e30a011',
  lastPublishedAt: '2026-08-28T14:20:00.000Z',
};

const THREE_DELIVERIES = [
  delivery({ id: 'one', deliveryId: 'one', commitHash: '1c88ea0', commitAuthor: 'Jonas', receivedAt: '2026-09-01T09:00:00.000Z' }),
  delivery({ id: 'two', deliveryId: 'two', commitHash: '7be0d31', receivedAt: '2026-09-02T09:00:00.000Z' }),
  delivery({ id: 'three', deliveryId: 'three', commitHash: 'a4f21c9', requiresMigrate: true, receivedAt: '2026-09-03T10:00:00.000Z' }),
];

function buildGate(deliveries: PendingDeployment[] = THREE_DELIVERIES): DeployGateModel {
  const gate = gateModule.deriveDeployGate(deliveries, BASELINE);
  if (!gate) throw new Error('expected a gate for a non-empty pending slice');
  return gate;
}

function renderForm(overrides: Partial<DeployGateFormProps> = {}) {
  return renderToStaticMarkup(
    createElement(gateModule.DeployGateForm, {
      titleId: 'gate-title',
      appName: 'Flow Deck',
      gate: buildGate(),
      databaseName: 'aioson_flow_deck',
      backupConfirmed: false,
      publishing: false,
      onBackupConfirmedChange: () => {},
      onCancel: () => {},
      onConfirm: () => {},
      ...overrides,
    }),
  );
}

/**
 * The `disabled` attribute React renders, told apart from the `disabled:`
 * utilities the Button primitive always carries in its class list.
 */
function isDisabled(html: string, label: string) {
  const tag = html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
  if (!tag) throw new Error(`no button labelled "${label}" in the rendered gate`);
  return /\sdisabled=""/.test(tag);
}

describe('migration declaration (RULE-pdc-03)', () => {
  it('AC-pdc-08: reads the declaration made in the push and never infers one', () => {
    // Everything about this delivery looks like a migration except the one
    // thing that decides: the developer did not declare it.
    const undeclared = delivery({
      commitMsg: 'Add prisma migration 20260903_add_archived_at',
      artifactUrl: 'https://aioson.com/artifacts/flow-deck/migrations.tar.gz',
      requiresMigrate: false,
    });

    expect(gateModule.deriveMigrationRequirement([undeclared])).toBeNull();
    expect(
      gateModule.deriveDeployGate([undeclared], BASELINE)?.steps.map((step) => step.id),
    ).toEqual(['build']);
    expect(
      renderToStaticMarkup(createElement(gateModule.MigrationNotice, { requirement: null })),
    ).toBe('');

    const declared = { ...undeclared, requiresMigrate: true };
    expect(gateModule.deriveMigrationRequirement([declared])).toEqual({
      declaredBy: 'Marina',
      declaredCommit: 'a4f21c9',
      declaredCount: 1,
    });
  });

  it('AC-pdc-08: names the requirement on the card, before the environment choice', () => {
    // The card mounts this above the environment picker; what it must carry is
    // the requirement itself and who declared it, in which push.
    const html = renderToStaticMarkup(
      createElement(gateModule.MigrationNotice, {
        requirement: gateModule.deriveMigrationRequirement(THREE_DELIVERIES),
      }),
    );

    expect(html).toContain('data-migration="required"');
    expect(html).toContain('Esta entrega exige migrate.');
    expect(html).toContain('Marina');
    expect(html).toContain('a4f21c9');
  });

  it('AC-pdc-08: attributes the requirement to the newest declaring delivery', () => {
    const older = delivery({
      id: 'older',
      commitHash: '1c88ea0',
      commitAuthor: 'Jonas',
      requiresMigrate: true,
      receivedAt: '2026-09-01T09:00:00.000Z',
    });

    expect(gateModule.deriveMigrationRequirement([older, ...THREE_DELIVERIES])).toEqual({
      declaredBy: 'Marina',
      declaredCommit: 'a4f21c9',
      declaredCount: 2,
    });
  });

  it('AC-pdc-08: no pending delivery means nothing to publish and no gate', () => {
    expect(gateModule.deriveDeployGate([], BASELINE)).toBeNull();
  });
});

describe('production gate (RULE-pdc-08)', () => {
  it('AC-pdc-08: presents the same elements as the desktop gate, in reading order', () => {
    const html = renderForm();

    expect(html).toContain('Publicar o Flow Deck em produção');
    expect(html).toContain('3 entregas, da 1c88ea0 à a4f21c9.');

    // What is irreversible, named step by step.
    expect(html).toContain('Passos irreversíveis nesta publicação');
    expect(html).toContain('prisma migrate deploy');
    expect(html).toContain('altera o schema e não desfaz sozinho');
    expect(html).toContain('troca do build servido em flow-deck.127-0-0-1.sslip.io');

    // The status the publication starts from.
    expect(html).toContain('Estado antes de publicar');
    expect(html).toContain('entregas pendentes: 3 (1c88ea0 → a4f21c9)');
    expect(html).toContain('migrations declaradas: 1 (a4f21c9)');
    expect(html).toContain('em produção agora: e30a011');
    expect(html).toContain('destino: flow-deck.127-0-0-1.sslip.io');

    // The backup to confirm, naming the database it covers.
    expect(html).toContain('Fiz o backup de aioson_flow_deck e confirmo que ele está íntegro.');
    expect(html).toContain('type="checkbox"');

    // Reading order: the consequence is read before the confirmation is asked
    // for, and the confirmation before the action is offered.
    const order = [
      'Passos irreversíveis nesta publicação',
      'Estado antes de publicar',
      'Fiz o backup de aioson_flow_deck',
      'Publicar em produção</button>',
    ].map((fragment) => html.indexOf(fragment));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((left, right) => left - right)).toEqual(order);
  });

  it('AC-pdc-08: blocks the publication until the backup is confirmed', () => {
    const blocked = renderForm({ backupConfirmed: false });
    expect(isDisabled(blocked, 'Publicar em produção')).toBe(true);
    expect(blocked).toContain('Confirme o backup para liberar a publicação.');
    expect(blocked).toMatch(/aria-describedby="gate-title-blocked"/);
    expect(blocked).toContain('id="gate-title-blocked"');

    const released = renderForm({ backupConfirmed: true });
    expect(isDisabled(released, 'Publicar em produção')).toBe(false);
    expect(released).not.toContain('Confirme o backup para liberar a publicação.');
    expect(released).toContain('checked=""');
  });

  it('AC-pdc-08: the action asks the guard, never the disabled attribute', () => {
    const onConfirm = vi.fn();

    expect(
      gateModule.requestGatePublication(
        { backupConfirmed: false, publishing: false },
        onConfirm,
      ),
    ).toEqual({ allowed: false, blockedBy: 'backup' });
    expect(onConfirm).not.toHaveBeenCalled();

    // An in-flight publication is not published twice by a second click.
    expect(
      gateModule.requestGatePublication({ backupConfirmed: true, publishing: true }, onConfirm),
    ).toEqual({ allowed: false, blockedBy: 'publishing' });
    expect(onConfirm).not.toHaveBeenCalled();

    expect(
      gateModule.requestGatePublication({ backupConfirmed: true, publishing: false }, onConfirm),
    ).toEqual({ allowed: true, blockedBy: null });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('AC-pdc-08: gates a publication with no migrate declared just the same', () => {
    const withoutMigrate = THREE_DELIVERIES.map((entry) => ({
      ...entry,
      requiresMigrate: false,
    }));
    const html = renderForm({ gate: buildGate(withoutMigrate), backupConfirmed: false });

    expect(html).not.toContain('prisma migrate deploy');
    expect(html).toContain('migrations declaradas: nenhuma');
    // RULE-pdc-05 does not depend on the migration: the build swap alone is
    // still a hard-to-reverse change, and the backup is still confirmed.
    expect(html).toContain('troca do build servido em flow-deck.127-0-0-1.sslip.io');
    expect(html).toContain('Fiz o backup de aioson_flow_deck');
    expect(isDisabled(html, 'Publicar em produção')).toBe(true);
  });

  it('AC-pdc-08: reports a single delivery and an app that never reached production', () => {
    const gate = buildGate([delivery({ requiresMigrate: true })]);
    const html = renderForm({
      gate: { ...gate, baseline: { host: BASELINE.host, lastPublishedCommit: null } },
      databaseName: null,
    });

    expect(html).toContain('1 entrega: a4f21c9.');
    expect(html).toContain('em produção agora: nunca publicado');
    expect(html).toContain('Fiz o backup do banco e confirmo que ele está íntegro.');
  });

  it('AC-pdc-08: holds the gate closed while the publication runs', () => {
    const html = renderForm({ backupConfirmed: true, publishing: true });

    expect(isDisabled(html, 'Publicando em produção…')).toBe(true);
    expect(isDisabled(html, 'Cancelar')).toBe(true);
  });
});

describe('the gate is the design system modal (RULE-pdc-05)', () => {
  it('AC-pdc-08: opens in the native dialog, with the title naming the action', () => {
    const html = renderToStaticMarkup(
      createElement(gateModule.DeployGateDialog, {
        open: true,
        appName: 'Flow Deck',
        gate: buildGate(),
        databaseName: 'aioson_flow_deck',
        onCancel: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toMatch(/^<dialog[^>]*data-open="true"/);
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`id="${labelledBy}">Publicar o Flow Deck em produção</h2>`);
    expect(html).toContain('Publicar em produção</button>');
  });

  it('AC-pdc-08: takes the focus trap and the keyboard from the platform', () => {
    const dialog = readFileSync(join(PANEL_ROOT, 'components', 'ui', 'dialog.tsx'), 'utf8');

    // `showModal()` is what buys the focus trap, the inert background and the
    // Escape key. The `open` attribute buys none of them and is never used.
    expect(dialog).toContain('showModal()');
    expect(dialog).toContain('onCancel');
    // `data-open` is only the styling hook. The element's own `open` attribute
    // is what would trade the modal behaviour for a plain box, so it is absent.
    expect(dialog).not.toMatch(/\sopen=\{/);

    for (const file of ['components/ui/dialog.tsx', 'components/features/DeployGateDialog.tsx']) {
      const source = readFileSync(join(PANEL_ROOT, ...file.split('/')), 'utf8');
      expect(source, `${file} must not fall back to a native dialog`).not.toMatch(
        /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/,
      );
    }
  });
});

// AC-pdc-15: the new surface is measured, not described. The tokens come from
// the panel's own stylesheet and the ratios follow WCAG 2.1.
type RGB = [number, number, number];

const SPACING_UTILITY =
  /\b(?:(?:m|p)[trblxy]?|gap(?:-[xy])?|space-[xy]|min-h|min-w|h|w)-(\d+(?:\.\d+)?|px)\b/g;
const ARBITRARY_LENGTH = /(\d+(?:\.\d+)?)(rem|px)\b/g;

function readThemeTokens(): Record<'light' | 'dark', (name: string) => RGB> {
  const css = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');
  const slotsOf = (selector: string): Record<string, RGB> => {
    const at = css.indexOf(selector);
    if (at < 0) throw new Error(`${selector} is not declared in globals.css`);
    const open = css.indexOf('{', at);
    const body = css.slice(open + 1, css.indexOf('}', open));
    return Object.fromEntries(
      [...body.matchAll(/--([\w-]+):\s*(\d+\s+\d+\s+\d+);/g)].map(([, slot, value]) => [
        slot,
        (value ?? '').trim().split(/\s+/).map(Number) as RGB,
      ]),
    );
  };

  // painel-peles turned the two theme blocks into skin blocks, so the pairs
  // below are measured on the skin the panel actually ships (CAP-pp-skin-aioson)
  // and resolved through the same utility-to-slot map the Tailwind config
  // consumes. Every skin declares both themes in full (RULE-pp-03), so neither
  // block inherits from the other.
  const lookup = (theme: 'light' | 'dark') => (utility: string): RGB => {
    const slots = slotsOf(`[data-skin='aioson'][data-theme='${theme}']`);
    const slot = COLOR_UTILITY_SLOTS[utility as ColorUtility];
    if (!slot) throw new Error(`${utility} is not a colour utility of the slot contract`);
    const value = slots[slot];
    if (!value) throw new Error(`--${slot} is not defined in the aioson ${theme} block`);
    return value;
  };

  return { light: lookup('light'), dark: lookup('dark') };
}

/**
 * The ink of the solid danger action, read from the component instead of
 * restated here. A literal would keep measuring 4.71:1 after the class it
 * stands for left the source — which is the silent regression this file
 * exists to prevent — so the class itself is what gets resolved, whether it
 * is still the prototype's arbitrary value or the token that replaces it.
 */
function readConfirmInk(token: (name: string) => RGB): RGB {
  const source = readFileSync(
    join(PANEL_ROOT, 'components', 'features', 'DeployGateDialog.tsx'),
    'utf8',
  );
  // The solid ground, told apart from the danger tints the gate also paints.
  const solid = [...source.matchAll(/className="([^"]*\bbg-danger(?![\w/-])[^"]*)"/g)];
  if (solid.length !== 1) {
    throw new Error(`expected one solid danger surface in the gate, found ${solid.length}`);
  }

  const classes = solid[0]?.[1] ?? '';
  const arbitrary = classes.match(/\btext-\[rgb\((\d+)[\s_](\d+)[\s_](\d+)\)\]/);
  if (arbitrary) return arbitrary.slice(1, 4).map(Number) as RGB;

  const named = classes.match(/\btext-([\w-]+)\b/);
  if (!named) throw new Error('the solid danger action paints no ink of its own');
  return token(named[1] as string);
}

function blend(ink: RGB, ground: RGB, alpha: number): RGB {
  return ink.map((channel, index) => channel * alpha + (ground[index] ?? 0) * (1 - alpha)) as RGB;
}

function contrastRatio(ink: RGB, ground: RGB) {
  const luminance = ([r, g, b]: RGB) => {
    const linear = (value: number) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const [lighter, darker] = [luminance(ink), luminance(ground)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

describe('gate visual floor (AC-pdc-15)', () => {
  it('clears 4.5:1 on every text pair the gate paints, in both themes', () => {
    // The confirm action is solid danger, as the prototype paints it. The ink
    // is now the `--sobre-perigo` slot behind `text-danger-fg`, so the pair is
    // read from the shipped skin instead of a literal, and a later token swap
    // cannot regress it silently.
    for (const [theme, token] of Object.entries(readThemeTokens())) {
      const pairs: Array<[string, RGB, RGB]> = [
        ['confirm action', readConfirmInk(token), token('danger')],
        ['dialog body', token('fg'), token('card')],
        ['dialog description', token('secondary'), token('card')],
        ['status output', token('fg'), token('subtle')],
        ['irreversible steps', token('fg'), blend(token('danger'), token('card'), 0.05)],
        ['migration notice', token('fg'), blend(token('warning'), token('card'), 0.05)],
      ];

      for (const [name, ink, ground] of pairs) {
        expect(
          Number(contrastRatio(ink, ground).toFixed(2)),
          `${theme} / ${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps every measured length of the gate on the 4px grid', () => {
    const measured: string[] = [];

    for (const file of ['components/ui/dialog.tsx', 'components/features/DeployGateDialog.tsx']) {
      const source = readFileSync(join(PANEL_ROOT, ...file.split('/')), 'utf8');
      // `text-muted` used to be the one panel ink that failed on the light
      // ground (2.6:1). painel-peles moved it onto `--fumaca`, which clears
      // the floor in every skin by contract (CAP-pp-contrast-floor), so the
      // fence is no longer the only thing holding the ratio up — it stays
      // because the pairs above cover only what they enumerate.
      expect(source, `${file} must not paint text in --color-muted`).not.toContain('text-muted');

      for (const [utility, step] of source.matchAll(SPACING_UTILITY)) {
        measured.push(utility);
        expect((step === 'px' ? 1 : Number(step) * 4) % 4, `${utility} is off the 4px grid`).toBe(0);
      }
      for (const [length, value, unit] of source.matchAll(ARBITRARY_LENGTH)) {
        measured.push(length);
        const pixels = unit === 'rem' ? Number(value) * 16 : Number(value);
        expect(pixels % 4, `${length} is off the 4px grid`).toBe(0);
      }
    }

    // A regex that stopped matching would pass while measuring nothing.
    expect(measured.length).toBeGreaterThan(10);
  });
});
