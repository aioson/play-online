import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../i18n/messages/pt-BR.json';

// QA-PDC-07 — the defect this file exists to prevent.
//
// `DeploySection` predates the Projects channel and publishes by pulling the
// branch: one click to `deploy.trigger`, which runs `prisma migrate deploy`
// (lifecycle/deploy.ts). It has no backup confirmation (RULE-pdc-05,
// RULE-pdc-08), no role check (RULE-pdc-06), and it never consumes the
// pendency (RULE-pdc-01).
//
// The channel card landed beside it on the same page, and both were titled
// "Deploy". So a `github` app showed two cards with one name, and the one
// without the gate published anyway — the gate was one click from irrelevant,
// and the operator had no way to tell which "Deploy" was which.
//
// Nothing caught it: every unit test rendered one card at a time, and the two
// only collide on the assembled page.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

let DeploySection: typeof import('../../components/features/DeploySection.js').DeploySection;

beforeAll(async () => {
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  DeploySection = (await import('../../components/features/DeploySection.js')).DeploySection;
});

const baseProps = {
  slug: 'flow-deck',
  gitRepoUrl: 'https://github.com/aioson/flow-deck.git',
  gitBranch: 'main',
  gitLastCommit: 'abcdef1234567890',
  deployHistory: [],
  deployAction: async () => ({ ok: true }),
};

function render(channelOwnsPublication: boolean) {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, { locale: 'pt-BR', timeZone: 'America/Sao_Paulo', messages, children: createElement(DeploySection, { ...baseProps, channelOwnsPublication }) }),
  );
}

describe('DeploySection beside the Projects channel (QA-PDC-07)', () => {
  it('keeps its own deploy while the channel is off', () => {
    // Pre-existing behaviour for a `github` app whose channel was never turned
    // on. Removing it there would take away the only deploy those apps have.
    expect(render(false)).toContain('Deploy</button>');
  });

  it('drops its ungated deploy once the channel owns publication', () => {
    const html = render(true);

    expect(html, 'the ungated publish must not sit beside the gate').not.toContain(
      'Deploy</button>',
    );
    expect(html).toContain('publication-owned-by-channel');
  });

  it('says where publication went, so the absence reads as a decision', () => {
    // The same reason AC-pdc-13 makes the role block explain itself: a control
    // that vanishes without a word reads as a broken page.
    const html = render(true);

    expect(html).toMatch(/canal Projetos/);
    expect(html).toMatch(/backup/);
  });

  it('never titles itself "Deploy", which is the channel card name', () => {
    for (const owned of [true, false]) {
      expect(render(owned)).not.toMatch(/>Deploy</);
    }
  });
});

describe('app detail page wiring (QA-PDC-07)', () => {
  const page = readFileSync(
    join(PANEL_ROOT, 'app', '(panel)', 'apps', '[slug]', 'page.tsx'),
    'utf8',
  );

  it('binds the card to the real channel state', () => {
    // A default of `false` means a dropped prop silently restores the bypass,
    // and only the assembled page can prove the binding is still there.
    expect(page).toMatch(/channelOwnsPublication=\{deployChannel\?\.status\.enabled === true\}/);
  });

  it('still renders both cards for a repository app', () => {
    // The fix is the action moving out, not the card disappearing: the history
    // and the tracked repository live here and nowhere else.
    expect(page).toContain('<DeploySection');
    expect(page).toContain('<DeployChannelCard');
  });
});
