import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AppOriginBadge } from '../../components/features/AppOriginBadge.js';
import { PlayOriginNotice } from '../../components/features/PlayOriginNotice.js';
import { appOriginKey, resolveAppChannelCards } from '../../lib/app-channel-cards.js';

// CAP-pdvb-panel-channel-view (AC-pdvb-34) — each app says where it came from;
// an app "Do Play" says its versions come from the Play desktop, and its
// detail shows neither the deliveries of the Repositório nor the update of the
// Catálogo. The texts exist in pt-BR and en.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = (locale: string) => JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'));

describe('AC-pdvb-34 the origin of an app', () => {
  it('AC-pdvb-34 a "Do Play" app has no publish action in the panel: neither deliveries nor update', () => {
    expect(resolveAppChannelCards('play')).toEqual({ showDeploy: false, showUpdate: false });
    expect(resolveAppChannelCards('github')).toEqual({ showDeploy: true, showUpdate: false });
    expect(resolveAppChannelCards('marketplace')).toEqual({ showDeploy: false, showUpdate: true });
  });

  it('the badge key for each channel', () => {
    expect(['play', 'github', 'marketplace', 'anything'].map(appOriginKey)).toEqual(['play', 'github', 'marketplace', 'marketplace']);
  });

  it.each(['pt-BR', 'en'])('%s has the three origins and the notice', (locale) => {
    const m = messages(locale);
    expect(Object.keys(m.apps.origin).sort()).toEqual(['github', 'marketplace', 'play']);
    for (const key of ['title', 'body', 'projectLabel']) expect(m.apps.detail.playNotice[key]).toMatch(/\S/);
  });

  it('AC-pdvb-34 pt-BR names the channels the way the PRD does', () => {
    expect(messages('pt-BR').apps.origin).toEqual({ play: 'Do Play', marketplace: 'Catálogo', github: 'Repositório' });
  });

  it('AC-pdvb-34 the notice renders the project label, and the badge its origin', () => {
    const m = messages('pt-BR').apps.detail.playNotice;
    const notice = renderToStaticMarkup(createElement(PlayOriginNotice, { title: m.title, body: m.body, projectLabel: 'loja-da-ana', projectLabelCaption: m.projectLabel }));
    expect(notice).toContain('As versões deste app vêm do Play desktop');
    expect(notice).toContain('loja-da-ana');
    expect(notice).toContain('data-play-origin-notice');
    expect(renderToStaticMarkup(createElement(AppOriginBadge, { origin: 'play', label: 'Do Play' }))).toContain('data-app-origin="play"');
  });

  it('AC-pdvb-34 the detail page renders the notice only for an app "Do Play"', () => {
    const page = readFileSync(join(PANEL_ROOT, 'app', '(panel)', 'apps', '[slug]', 'page.tsx'), 'utf8');
    expect(page).toMatch(/app\.installSource === 'play' && \(\s*<PlayOriginNotice/);
  });
});
