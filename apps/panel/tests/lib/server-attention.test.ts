import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-sinais, BR-bgr-16, AC-bgr-25) — the "Pede
// atenção" block of Serviços, rendered with the real pt-BR catalog: each
// signal's words and actions (a server down is an alert naming the apps
// without their database; the queue near its cap links to its keys; the disk
// names the server), and no block without a signal.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../lib/db-server-actions.js', () => ({}));

import { ServerAttention, signalText } from '../../components/features/services/ServerAttention.js';
import type { ServerRowViewModel, ServerSignalView } from '../../lib/db-server-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'services.servers' as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
}

const MB = 1024 * 1024;
const PANEL: ServerRowViewModel = { key: 'panel', engine: 'mariadb', packageEngine: null, state: 'panel', version: '10.6.23', usage: { databases: 5, dataBytes: 48 * MB }, reason: 'panel_server', apps: [], job: null, actions: ['detail', 'logs'] };
const PG: ServerRowViewModel = { key: 'postgresql', engine: 'postgresql', packageEngine: null, state: 'stopped', version: '14.13', usage: null, reason: null, apps: ['agenda-clinica', 'loja'], job: null, actions: ['restart', 'logs'] };
const CACHE: ServerRowViewModel = { key: 'redis-cache', engine: 'redis', packageEngine: null, state: 'running', version: '7.0.15', usage: { memoryUsedBytes: 250 * MB, maxmemoryBytes: 256 * MB }, reason: null, apps: [], job: null, actions: ['detail'] };
const QUEUE: ServerRowViewModel = { ...CACHE, key: 'redis-queue', usage: { memoryUsedBytes: 233 * MB, maxmemoryBytes: 256 * MB } };

function render(signals: ServerSignalView[], rows: ServerRowViewModel[] = [PANEL, PG, CACHE, QUEUE]) {
  return renderToStaticMarkup(createElement(ServerAttention, { signals, rows, onRestart: vi.fn(), onLogs: vi.fn(), onDetail: vi.fn() }));
}

describe('"Pede atenção" — AC-bgr-25', () => {
  it('AC-bgr-25: a server down is an alert naming every app without its database, with "Reiniciar" and "Ver log"', () => {
    const html = render([{ kind: 'server_down', target: 'postgresql', apps: ['agenda-clinica', 'loja'], actions: ['restart', 'logs'] }]);
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain('PostgreSQL está fora');
    expect(text(html)).toContain('agenda-clinica');
    expect(text(html)).toContain('loja');
    expect(html).toContain('data-signal-action="restart"');
    expect(html).toContain('data-signal-action="logs"');
  });

  it('AC-bgr-25: the queue near its cap links to its keys in Dados › Redis; the cache near its cap offers only its detail', () => {
    const queue = render([{ kind: 'redis_near_cap', target: 'redis-queue', percent: 91, actions: ['queue_keys', 'detail'] }]);
    expect(text(queue)).toContain('Redis · fila em 91% do teto');
    expect(queue).toContain('href="/workbench/redis?server=queue"');
    expect(queue).toContain('data-signal-action="queue_keys"');
    expect(queue).not.toContain('role="alert"');

    const cache = render([{ kind: 'redis_near_cap', target: 'redis-cache', percent: 98, actions: ['detail'] }]);
    expect(text(cache)).toContain('98% do teto');
    expect(cache).not.toContain('data-signal-action="queue_keys"');
    expect(cache).toContain('data-signal-action="detail"');
  });

  it('AC-bgr-25: a full data disk names the server, the panel\'s included', () => {
    expect(signalText({ kind: 'disk_full', target: 'panel', percent: 86, actions: ['detail'] }, PANEL, t).title).toContain('86%');
    expect(text(render([{ kind: 'disk_full', target: 'panel', percent: 86, actions: ['detail'] }]))).toContain('Disco dos dados de MariaDB · servidor do Play em 86%');
  });

  it('AC-bgr-25: no signal, no block', () => {
    expect(render([])).toBe('');
  });
});
