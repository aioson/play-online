import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLOR_UTILITY_SLOTS, type ColorUtility } from '../../lib/skins.js';

// CAP-pdc-project-surface — AC-pdc-05, AC-pdc-12 and AC-pdc-16.
// The component is rendered through React's production server renderer so the
// assertions cover its real markup without introducing a parallel demo.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

const translations = {
  title: 'Deploy',
  status: {
    disabled: 'Canal desligado',
    upToDate: 'Em dia',
    pending: '{count} entregas esperando',
  },
  enable: {
    body: 'Ligue o canal Projetos para receber as entregas deste repositório.',
    cta: 'Ligar canal',
    enabling: 'Ligando…',
    failed: 'Não foi possível ligar o canal.',
    memberBody: 'O canal ainda não foi ligado. Ligar é do dono da instalação.',
  },
  role: {
    memberTitle: 'Você lê esta pendência, mas não publica.',
    memberBody:
      'Publicar em produção é do dono e do administrador do workspace. A entrega está aqui e continua esperando; o que falta é o papel, não a entrega.',
  },
  publish: {
    cta: 'Publicar em produção',
    failed: 'Não foi possível publicar em produção.',
  },
  migration: {
    title: 'Esta entrega exige migrate.',
    body: 'Declarado por {author} no push de {commit}. Publicar em produção roda a migration antes de subir.',
  },
  gate: {
    title: 'Publicar o {app} em produção',
    summary: '{count} entregas, da {from} a {to}.',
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
  lastPublished: 'Última publicação',
  neverPublished: 'Ainda não houve publicação em produção.',
  publishedBy: 'Publicado por',
  commit: 'Commit',
  emptyHint: 'Nada esperando. Quando o dev sinalizar, a entrega aparece aqui.',
  pendingSince: 'Desde a última publicação em produção, em {date}.',
  pendingSinceNever: 'Entregas ainda não publicadas em produção.',
  deliveryAuthor: 'por {author}',
  showAll: 'Ver as {count} entregas ↓',
  showRecent: 'Mostrar só as mais recentes ↑',
};

function interpolate(message: string, values?: Record<string, unknown>) {
  return Object.entries(values ?? {}).reduce(
    (result, [key, value]) => result.replace(`{${key}}`, String(value)),
    message,
  );
}

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ kind: 'mutation' | 'query'; procedure: string; input: unknown }>,
  result: { ok: true, data: {} } as
    | { ok: true; data: unknown }
    | { ok: false; errorMessage: string },
  results: [] as Array<
    { ok: true; data: unknown } | { ok: false; errorMessage: string }
  >,
  revalidatePath: vi.fn(),
  refresh: vi.fn(),
}));

// The namespace is honoured rather than ignored: the card nests components
// that scope themselves to `apps.detail.deploy.gate` and `.migration`, and a
// flat mock would resolve their keys against the wrong node and hand the
// component `undefined` where the real catalog has a string.
const ROOT_NAMESPACE = 'apps.detail.deploy';

function lookup(path: string): unknown {
  return path.split('.').reduce<unknown>((value, part) => {
    if (typeof value !== 'object' || value === null) return undefined;
    return (value as Record<string, unknown>)[part];
  }, translations);
}

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const scoped =
      namespace && namespace.startsWith(ROOT_NAMESPACE)
        ? namespace.slice(ROOT_NAMESPACE.length).replace(/^\./, '')
        : '';
    const resolved = lookup(scoped ? `${scoped}.${key}` : key);
    // A missing key surfaces as the key itself, the way next-intl reports one,
    // instead of crashing the render and hiding which key is absent.
    return typeof resolved === 'string' ? interpolate(resolved, values) : key;
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.calls.push({ kind: 'mutation', procedure, input });
    return mocks.results.shift() ?? mocks.result;
  }),
  queryCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.calls.push({ kind: 'query', procedure, input });
    return mocks.results.shift() ?? mocks.result;
  }),
}));

import {
  enableDeployChannelAction,
  getDeployChannelStatusAction,
  listPendingDeploymentsAction,
} from '../../lib/deploy-actions.js';
import type {
  DeployChannelCardProps,
  PendingDelivery,
} from '../../components/features/DeployChannelCard.js';

let DeployChannelCard: typeof import('../../components/features/DeployChannelCard.js').DeployChannelCard;
let derivePendingDeliveryView: typeof import('../../components/features/DeployChannelCard.js').derivePendingDeliveryView;
let resolveAppChannelCards: typeof import('../../lib/app-channel-cards.js').resolveAppChannelCards;

beforeAll(async () => {
  // The panel's Vitest config preserves JSX and existing UI primitives rely on
  // Next's automatic runtime. Expose React only for this Node renderer.
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  const component = await import('../../components/features/DeployChannelCard.js');
  DeployChannelCard = component.DeployChannelCard;
  derivePendingDeliveryView = component.derivePendingDeliveryView;
  resolveAppChannelCards = (await import('../../lib/app-channel-cards.js')).resolveAppChannelCards;
});

// AC-pdc-15 measures the delivered surface instead of describing it: the tokens
// come from the panel's own stylesheet and the ratios follow WCAG 2.1.
type RGB = [number, number, number];

const SPACING_UTILITY =
  /\b(?:(?:m|p)[trblxy]?|gap(?:-[xy])?|space-[xy]|min-h|min-w|h|w)-(\d+(?:\.\d+)?|px)\b/g;
const ARBITRARY_LENGTH = /(\d+(?:\.\d+)?)(rem|px)\b/g;

type ThemeTokens = (name: string) => RGB;

function spacingStepToPixels(step: string | undefined) {
  return step === 'px' ? 1 : Number(step) * 4;
}

function readThemeTokens(): Record<'light' | 'dark', ThemeTokens> {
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
  // block inherits from the other. A renamed slot or a utility that leaves the
  // contract fails loudly here instead of silently measuring `undefined`.
  const lookup = (theme: 'light' | 'dark'): ThemeTokens => {
    const slots = slotsOf(`[data-skin='aioson'][data-theme='${theme}']`);
    return (utility) => {
      const slot = COLOR_UTILITY_SLOTS[utility as ColorUtility];
      if (!slot) throw new Error(`${utility} is not a colour utility of the slot contract`);
      const value = slots[slot];
      if (!value) throw new Error(`--${slot} is not defined in the aioson ${theme} block`);
      return value;
    };
  };

  return { light: lookup('light'), dark: lookup('dark') };
}

function blend(ink: RGB, ground: RGB, alpha: number): RGB {
  return ink.map((channel, index) => channel * alpha + (ground[index] ?? 0) * (1 - alpha)) as RGB;
}

function relativeLuminance([r, g, b]: RGB) {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(ink: RGB, ground: RGB) {
  const inkLuminance = relativeLuminance(ink);
  const groundLuminance = relativeLuminance(ground);
  const lighter = Math.max(inkLuminance, groundLuminance);
  const darker = Math.min(inkLuminance, groundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

const ENABLED_STATUS = {
  enabled: true,
  enabledAt: '2026-09-01T12:00:00.000Z',
  lastPublishedAt: '2026-09-02T14:20:00.000Z',
  lastPublishedBy: 'Marina',
  lastPublishedCommit: 'e30a011',
};

/** RULE-pdc-06: the default identity here publishes, so a test that cares
 *  about the role says so by overriding it. */
const PUBLISHER_ACCESS = {
  visible: true,
  canReadPending: true,
  canPublish: true,
  publishBlockedBy: null,
} as const;

function renderCard(overrides: Partial<DeployChannelCardProps> = {}) {
  return renderToStaticMarkup(
    createElement(DeployChannelCard, {
      appSlug: 'flow-deck',
      installSource: 'github',
      status: ENABLED_STATUS,
      deliveries: [],
      access: PUBLISHER_ACCESS,
      host: 'flow-deck.exemplo.com',
      ...overrides,
    }),
  );
}

describe('deploy channel actions (IF-001)', () => {
  beforeEach(() => {
    mocks.calls = [];
    mocks.result = { ok: true, data: { ok: true, ...ENABLED_STATUS } };
    mocks.results = [];
    vi.clearAllMocks();
  });

  it('uses the internal tRPC procedures agreed with the backend lane', async () => {
    mocks.results = [
      {
        ok: true,
        data: {
          ok: true,
          enabledAt: ENABLED_STATUS.enabledAt,
          alreadyEnabled: false,
        },
      },
      { ok: true, data: { ok: true, ...ENABLED_STATUS } },
    ];
    await expect(enableDeployChannelAction('flow-deck')).resolves.toEqual({
      ok: true,
      ...ENABLED_STATUS,
    });

    await getDeployChannelStatusAction('flow-deck');

    mocks.result = {
      ok: true,
      data: { ok: true, items: [], total: 0, lastPublishedAt: null },
    };
    await expect(listPendingDeploymentsAction('flow-deck')).resolves.toEqual({
      ok: true,
      deliveries: [],
      total: 0,
      lastPublishedAt: null,
    });

    expect(mocks.calls).toEqual([
      { kind: 'mutation', procedure: 'deploy.channelEnable', input: { slug: 'flow-deck' } },
      { kind: 'query', procedure: 'deploy.channelStatus', input: { slug: 'flow-deck' } },
      { kind: 'query', procedure: 'deploy.channelStatus', input: { slug: 'flow-deck' } },
      { kind: 'query', procedure: 'deploy.pendingList', input: { slug: 'flow-deck' } },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/flow-deck');
  });

  it('does not claim success when IF-001 returns a domain failure', async () => {
    mocks.result = { ok: true, data: { ok: false, errorMessage: 'catalog app refused' } };

    await expect(enableDeployChannelAction('catalog-app')).resolves.toEqual({
      ok: false,
      errorMessage: 'catalog app refused',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('DeployChannelCard', () => {
  it('AC-pdc-05: derives only deliveries after the last production publication', () => {
    const deliveries: PendingDelivery[] = [
      {
        id: 'old',
        deliveryId: 'old',
        commitHash: '0000000',
        commitMsg: 'Já publicado',
        commitAuthor: 'Jonas',
        branch: 'main',
        requiresMigrate: false,
        artifactUrl: null,
        artifactSha256: null,
        receivedAt: '2026-09-02T14:19:59.000Z',
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `new-${index}`,
        deliveryId: `new-${index}`,
        commitHash: `a4f21c${index}`,
        commitMsg: `Entrega ${index + 1}`,
        commitAuthor: index === 0 ? 'Marina' : 'Jonas',
        branch: 'main',
        requiresMigrate: false,
        artifactUrl: null,
        artifactSha256: null,
        receivedAt: `2026-09-03T1${index}:00:00.000Z`,
      })),
    ];

    const view = derivePendingDeliveryView(
      deliveries,
      ENABLED_STATUS.lastPublishedAt,
      false,
    );

    expect(view.total).toBe(4);
    expect(view.visible).toHaveLength(3);
    expect(view.visible.map((delivery) => delivery.id)).toEqual(['new-3', 'new-2', 'new-1']);
    expect(view.visible.some((delivery) => delivery.id === 'old')).toBe(false);
  });

  it('AC-pdc-05: mounts author, message, date, total and the expansion control', () => {
    const deliveries: PendingDelivery[] = Array.from({ length: 4 }, (_, index) => ({
      id: `delivery-${index}`,
      deliveryId: `delivery-${index}`,
      commitHash: `a4f21c${index}`,
      commitMsg: `Mensagem ${index + 1}`,
      commitAuthor: index === 3 ? 'Marina' : 'Jonas',
      branch: 'main',
      requiresMigrate: false,
      artifactUrl: null,
      artifactSha256: null,
      receivedAt: `2026-09-03T1${index}:00:00.000Z`,
    }));

    const html = renderCard({ deliveries });

    expect(html).toContain('4 entregas esperando');
    expect(html).toContain('Marina');
    expect(html).toContain('Mensagem 4');
    expect(html).toContain('dateTime="2026-09-03T13:00:00.000Z"');
    expect(html).toContain('Ver as 4 entregas ↓');
    expect(html).not.toContain('Mensagem 1');
  });

  it('AC-pdc-12: keeps the empty card visible as up to date, never as an error', () => {
    const html = renderCard();

    expect(html).toContain('data-state="empty"');
    expect(html).toContain('Deploy');
    expect(html).toContain('Em dia');
    expect(html).toContain('Última publicação');
    expect(html).toContain('e30a011');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('text-danger');
  });

  it('AC-pdc-12 and AC-pdc-05: sets title and state badge on one row in every state', () => {
    // The shared CardHeader is a block. Handing it `flex-row` without `flex`
    // silently stacks the badge under the title, which reads as a broken card
    // and no string assertion would have caught it.
    const states = [
      renderCard({ status: { ...ENABLED_STATUS, enabled: false } }),
      renderCard(),
      renderCard({
        deliveries: [
          {
            id: 'only',
            deliveryId: 'only',
            commitHash: 'a4f21c9',
            commitMsg: 'Corrige ordenação dos cartões',
            commitAuthor: 'Marina',
            branch: 'main',
            requiresMigrate: false,
            artifactUrl: null,
            artifactSha256: null,
            receivedAt: '2026-09-03T10:00:00.000Z',
          },
        ],
      }),
    ];

    for (const html of states) {
      const titleRow = html.match(/<div class="([^"]*)"><h3[^>]*>Deploy<\/h3>/);
      expect(titleRow?.[1]?.split(' ') ?? []).toContain('flex');
      // The badge is the h3's sibling inside that row, not a block below it.
      expect(html).toMatch(/<\/h3><span class="[^"]*\brounded-sm\b[^"]*">/);
    }
  });

  it('AC-pdc-16: excludes Deploy from marketplace apps while preserving Update ownership', () => {
    expect(resolveAppChannelCards('marketplace')).toEqual({
      showDeploy: false,
      showUpdate: true,
    });
    expect(renderCard({ installSource: 'marketplace' })).toBe('');
    expect(resolveAppChannelCards('github')).toEqual({
      showDeploy: true,
      showUpdate: false,
    });
  });

  it('AC-pdc-15: every text pair the card renders clears 4.5:1 in both themes', () => {
    for (const [theme, token] of Object.entries(readThemeTokens())) {
      // Each pair is an ink the card actually paints over the surface it lands
      // on. The badges tint their ground at 10%, so the ink is measured over
      // the composite, not over the raw accent.
      const pairs: Array<[string, RGB, RGB]> = [
        ['delivery message', token('fg'), token('card')],
        ['lead, metadata and hint', token('secondary'), token('card')],
        ['up to date badge', token('fg'), blend(token('success'), token('card'), 0.1)],
        ['pending badge', token('fg'), blend(token('warning'), token('card'), 0.1)],
        ['channel off badge', token('secondary'), token('subtle')],
      ];

      for (const [name, ink, ground] of pairs) {
        expect(
          Number(contrastRatio(ink, ground).toFixed(2)),
          `${theme} / ${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('AC-pdc-15: keeps every measured length of the card on the 4px grid', () => {
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'DeployChannelCard.tsx'),
      'utf8',
    );

    // `text-muted` is the one panel ink that fails on the light ground (2.6:1).
    // The contrast test above only covers the pairs it enumerates, so the token
    // stays fenced off here.
    expect(source).not.toContain('text-muted');

    const measured: string[] = [];
    for (const [utility, step] of source.matchAll(SPACING_UTILITY)) {
      measured.push(utility);
      expect(spacingStepToPixels(step) % 4, `${utility} is off the 4px grid`).toBe(0);
    }
    for (const [length, value, unit] of source.matchAll(ARBITRARY_LENGTH)) {
      measured.push(length);
      const pixels = unit === 'rem' ? Number(value) * 16 : Number(value);
      expect(pixels % 4, `${length} is off the 4px grid`).toBe(0);
    }
    // A regex that stopped matching would pass this test while measuring
    // nothing, so the sample size is asserted too.
    expect(measured.length).toBeGreaterThan(10);
  });
});

describe('deploy channel publication (CAP-pdc-migration-notice, CAP-pdc-staged-deploy)', () => {
  const delivery = (overrides: Record<string, unknown> = {}) => ({
    id: 'd1',
    deliveryId: 'd1',
    commitHash: 'a4f21c0',
    commitMsg: 'Ajusta o cálculo do saldo',
    commitAuthor: 'Marina',
    branch: 'main',
    requiresMigrate: false,
    artifactUrl: 'https://aioson.com/artifacts/d1.tgz',
    artifactSha256: 'a'.repeat(64),
    receivedAt: '2026-09-03T10:00:00.000Z',
    ...overrides,
  });

  it('RULE-pdc-05: the card offers the gate and never publishes straight from the button', () => {
    const html = renderCard({ deliveries: [delivery()] });

    expect(html).toContain('data-action="publish"');
    // The dialog is mounted closed: the confirmation is what releases the act.
    expect(html).toContain('Confirme o backup para liberar a publicação.');
  });

  it('AC-pdc-08 / RULE-pdc-03: a declared migration is announced before the action, not after it', () => {
    const html = renderCard({ deliveries: [delivery({ requiresMigrate: true })] });

    expect(html).toContain('data-migration="required"');
    expect(html).toContain('Esta entrega exige migrate.');
    // Read before the choice: the notice precedes the publish control in the
    // document order the operator reads.
    expect(html.indexOf('data-migration="required"')).toBeLessThan(
      html.indexOf('data-action="publish"'),
    );
  });

  it('AC-pdc-08: a migration declared outside the collapsed slice is still announced', () => {
    // Five deliveries collapse to three; the migration is declared in the
    // oldest, which the card does not show but the publication still runs.
    const deliveries = Array.from({ length: 5 }, (_, index) =>
      delivery({
        id: `d${index}`,
        deliveryId: `d${index}`,
        commitHash: `c${index}`,
        requiresMigrate: index === 0,
        receivedAt: `2026-09-03T1${index}:00:00.000Z`,
      }),
    );

    const html = renderCard({ deliveries });

    expect(html).toContain('data-migration="required"');
    expect(html).toContain('c0');
  });

  it('AC-pdc-12: nothing waiting means no gate to open', () => {
    const html = renderCard({ deliveries: [] });

    expect(html).toContain('data-state="empty"');
    expect(html).not.toContain('data-action="publish"');
  });
});

describe('deploy channel role (CAP-pdc-membership-visibility)', () => {
  const PENDING_DELIVERY = {
    id: 'pending-1',
    deliveryId: 'pending-1',
    commitHash: 'a4f21c0',
    commitMsg: 'Ajusta o cálculo do saldo',
    commitAuthor: 'Marina',
    branch: 'main',
    requiresMigrate: false,
    artifactUrl: null,
    artifactSha256: null,
    receivedAt: '2026-09-03T10:00:00.000Z',
  };

  const MEMBER_ACCESS = {
    visible: true,
    canReadPending: true,
    canPublish: false,
    publishBlockedBy: 'role' as const,
  };

  it('AC-pdc-13: a MEMBER reads the whole pending list and is told the block is the role', () => {
    const html = renderCard({ deliveries: [PENDING_DELIVERY], access: MEMBER_ACCESS });

    // The work is readable — the block is about publishing, not about seeing.
    expect(html).toContain('Ajusta o cálculo do saldo');
    expect(html).toContain('Marina');
    expect(html).toContain('data-state="role-blocked"');
    expect(html).toContain('Você lê esta pendência, mas não publica.');
    expect(html).toContain('do dono e do administrador do workspace');

    // RULE-pdc-06: neither the action nor the gate it opens exists here. A
    // disabled button would still be a button, and the gate is the thing that
    // must not be reachable. The assertion is on the control, not on the
    // wording — the explanation itself names the act it is denying.
    expect(html).not.toContain('data-action="publish"');
    expect(html).not.toContain('Confirme o backup para liberar a publicação.');
  });

  it('AC-pdc-13: the block never reads as "nothing to publish"', () => {
    const withWork = renderCard({ deliveries: [PENDING_DELIVERY], access: MEMBER_ACCESS });

    // The same identity, the same denial, with work waiting: the card must not
    // present the refusal through the empty state, which would blame the
    // delivery for what the role decided.
    expect(withWork).toContain('data-state="pending"');
    expect(withWork).not.toContain('data-state="empty"');
    expect(withWork).not.toContain(translations.emptyHint);
  });

  it('AC-pdc-11: an unresolved role gets no surface to read the app from', () => {
    const html = renderCard({
      deliveries: [PENDING_DELIVERY],
      access: {
        visible: false,
        canReadPending: false,
        canPublish: false,
        publishBlockedBy: null,
      },
    });

    expect(html).toBe('');
    // Not even the commit message leaks: absence is the whole answer.
    expect(html).not.toContain('Ajusta o cálculo do saldo');
  });

  it('RULE-pdc-11: enabling the channel is the owner act, so a MEMBER gets no switch', () => {
    const html = renderCard({
      status: { ...ENABLED_STATUS, enabled: false },
      access: MEMBER_ACCESS,
    });

    expect(html).toContain('data-state="off"');
    expect(html).not.toContain('Ligar canal');
    expect(html).toContain('Ligar é do dono da instalação.');
  });

  it('RULE-pdc-06: an OWNER or ADMIN keeps the switch and carries no role block', () => {
    const html = renderCard({
      status: { ...ENABLED_STATUS, enabled: false },
    });

    expect(html).toContain('Ligar canal');
    expect(html).not.toContain('data-state="role-blocked"');
  });
});

describe('deploy channel copy', () => {
  it('AC-pdc-13: provides the role copy in both locales', () => {
    for (const locale of ['pt-BR', 'en']) {
      const messages = JSON.parse(
        readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
      ) as {
        apps?: {
          detail?: {
            deploy?: {
              role?: Record<string, unknown>;
              enable?: Record<string, unknown>;
            };
          };
        };
      };
      const deploy = messages.apps?.detail?.deploy;

      expect(deploy?.role?.memberTitle, `${locale} role.memberTitle`).toBeTruthy();
      expect(deploy?.role?.memberBody, `${locale} role.memberBody`).toBeTruthy();
      expect(deploy?.enable?.memberBody, `${locale} enable.memberBody`).toBeTruthy();
    }
  });

  it('AC-pdc-05 and AC-pdc-12: provides the surface copy in both locales', () => {
    for (const locale of ['pt-BR', 'en']) {
      const messages = JSON.parse(
        readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
      ) as { apps?: { detail?: { deploy?: Record<string, unknown> } } };
      const deploy = messages.apps?.detail?.deploy;

      expect(deploy).toBeTruthy();
      expect(deploy?.title).toBeTruthy();
      expect(deploy?.status).toBeTruthy();
      expect(deploy?.lastPublished).toBeTruthy();
      expect(deploy?.emptyHint).toBeTruthy();
      expect(deploy?.showAll).toBeTruthy();
    }
  });
});
