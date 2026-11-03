import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-card-app, AC-bgr-44) — the "Redis do app" card,
// rendered with the real pt-BR catalog: the prefix, the user, the keys on
// each server, the four variables and "Abrir no Redis"; the external Redis by
// its host; the empty state; a core that did not answer.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});

import { AppRedisCard, redisWorkbenchHref } from '../../components/features/AppRedisCard.js';

const VARIABLES = ['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX'];

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('the "Redis do app" card (AC-bgr-44)', () => {
  it('AC-bgr-44: prefix, user, keys on each server, the four variables and "Abrir no Redis"', () => {
    const html = renderToStaticMarkup(
      createElement(AppRedisCard, { status: { used: true, kind: 'managed', prefix: 'queue-probe:', username: 'queue-probe', keys: { cache: 0, queue: 2 }, variables: VARIABLES } }),
    );
    expect(html).toContain('data-kind="managed"');
    expect(text(html)).toContain('Redis do app criado pelo Play');
    expect(text(html)).toContain('Prefixo queue-probe:*');
    expect(text(html)).toContain('Usuário queue-probe (ACL, só o prefixo)');
    expect(text(html)).toContain('Chaves 0 no cache · 2 na fila');
    for (const name of VARIABLES) expect(text(html)).toContain(name);
    expect(html.match(/<a[^>]*data-app-redis-action="workbench"[^>]*>/)![0]).toContain('href="/workbench/redis?prefix=queue-probe"');
    expect(text(html)).toContain('Abrir no Redis');
    expect(html).not.toContain('redis://');
  });

  it('a server that did not answer shows "?" for its keys; an external Redis is named by its host, without "Abrir no Redis"', () => {
    const partial = renderToStaticMarkup(
      createElement(AppRedisCard, { status: { used: true, kind: 'managed', prefix: 'queue-probe:', username: 'queue-probe', keys: { cache: 3 }, variables: VARIABLES } }),
    );
    expect(text(partial)).toContain('3 no cache · ? na fila');

    const external = renderToStaticMarkup(
      createElement(AppRedisCard, { status: { used: true, kind: 'external', prefix: 'loja:', username: 'loja', host: 'redis.exemplo.com', keys: {}, variables: VARIABLES } }),
    );
    expect(text(external)).toContain('externo');
    expect(text(external)).toContain('Servidor Redis externo em redis.exemplo.com');
    expect(external).not.toContain('data-app-redis-action="workbench"');
  });

  it('AC-bgr-44: "Este app não usa Redis", with why; a core that did not answer is said so', () => {
    const empty = renderToStaticMarkup(createElement(AppRedisCard, { status: { used: false } }));
    expect(empty).toContain('data-kind="none"');
    expect(text(empty)).toContain('Este app não usa Redis');
    expect(text(empty)).toContain('O Play cria o Redis de um app quando o .env.example dele declara REDIS_URL.');

    expect(text(renderToStaticMarkup(createElement(AppRedisCard, { status: null })))).toContain('Não foi possível ler o Redis deste app agora.');
    expect(redisWorkbenchHref('a b:')).toBe('/workbench/redis?prefix=a%20b');
  });
});
