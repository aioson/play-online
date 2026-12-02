import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// banco-do-app (CAP-bda-uninstall, RULE-bda-07, AC-bda-12) — the uninstall
// confirmation, rendered with the real pt-BR catalog: the design-system modal
// with the typed slug, and the line that names the database the uninstall
// deletes — or says the external one is kept.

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
vi.mock('../../lib/app-actions.js', () => ({ uninstallAppAction: vi.fn() }));

import { UninstallConfirm, uninstallDatabaseLine, uninstallErrorText, uninstallRedisLine } from '../../components/features/UninstallConfirm.js';
import type { AppDatabaseStatusView } from '../../lib/database-actions.js';
import { afterUninstallHref, uninstallNotice } from '../../lib/uninstall-notice.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'apps.uninstall' as never }) as unknown as (
  key: string,
  values?: Record<string, string>,
) => string;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const PLAY_SERVER: AppDatabaseStatusView = {
  kind: 'play_server',
  name: 'aioson_app_db_probe',
  engine: 'mariadb',
  hostLabel: '127.0.0.1',
  canCreate: false,
  canConnectExternal: false,
  playServer: { available: false },
  hasMigrations: true,
};

it('AC-pdvb-26 names the backups and deleted folders and links to the removed copies after removal (AC-vad-17)', () => {
  const backupRoot = '/srv/play/backups';
  const html = renderToStaticMarkup(createElement(UninstallConfirm, { slug: 'db-probe', database: null, backupRoot }));
  expect(text(html)).toContain('PostgreSQL, MySQL, Redis e SQLite');
  expect(text(html)).toContain('As outras pastas de dados são apagadas sem cópia.');
  expect(html).toContain('href="/workbench/removed"');
  expect(text(html)).not.toContain(backupRoot);
  const backupPath = `${backupRoot}/db-probe-r42/sqlite.tar`;
  const href = new URL(afterUninstallHref('db-probe', undefined, backupPath), 'http://localhost');
  expect(uninstallNotice(Object.fromEntries(href.searchParams))).toEqual({ slug: 'db-probe', removedCopy: true });
  expect(uninstallNotice({ uninstalled: 'db-probe', backup: '/srv/../etc' })).toBeNull();
});

describe('the uninstall confirmation (AC-bda-12)', () => {
  it('AC-bda-12: is the design-system modal, names the app and the database, and the verb waits for the typed slug', () => {
    const html = renderToStaticMarkup(createElement(UninstallConfirm, { slug: 'db-probe', database: PLAY_SERVER }));

    expect(html).toContain('<dialog');
    expect(text(html)).toContain('Desinstalar db-probe');
    expect(text(html)).toContain('O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados.');
    expect(html).toContain('data-uninstall-database="play_server"');
    expect(text(html)).toContain('Digite db-probe para confirmar:');
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*data-uninstall-confirm/);
    expect(text(html)).toContain('Cancelar');
    // The field is a confirmation, not a credential: no autofill, no spellcheck.
    expect(html).toMatch(/autocomplete="off"/i);
    expect(html).toMatch(/spellcheck="false"/i);
  });

  it('AC-bda-12 (QA-BDA-01): the app_<slug> the Repository channel created is named as deleted — with no user of its own', () => {
    const repository: AppDatabaseStatusView = { ...PLAY_SERVER, name: 'app_db_probe', channel: 'repository' };
    expect(uninstallDatabaseLine(repository, t)).toEqual({
      kind: 'play_server',
      text: 'O banco app_db_probe será apagado do servidor do Play, com todos os dados.',
    });

    const html = renderToStaticMarkup(createElement(UninstallConfirm, { slug: 'db-probe', database: repository }));
    expect(html).toContain('data-uninstall-database="play_server"');
    expect(text(html)).toContain('O banco app_db_probe será apagado do servidor do Play, com todos os dados.');
    expect(text(html)).not.toContain('usuário dele');
    expect(text(html)).not.toContain('não será apagado');
  });

  it('AC-bda-12: a container database is named with its volume', () => {
    const line = uninstallDatabaseLine({ ...PLAY_SERVER, kind: 'container', name: 'app_flow_deck', engine: 'postgresql', hostLabel: 'flow-deck-db.db.internal', containerId: '30' }, t);
    expect(line).toEqual({ kind: 'container', text: 'O banco app_flow_deck (container gerenciado) será apagado junto com o volume de dados.' });
  });

  it('RULE-bgr-19 (QA-BGR-F1): a database on a server the Play installed is named, with that server', () => {
    const line = uninstallDatabaseLine({ ...PLAY_SERVER, kind: 'installed_server', name: 'aioson_app_queue_probe', engine: 'postgresql' }, t);
    expect(line).toEqual({ kind: 'installed_server', text: 'O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados.' });
    const html = renderToStaticMarkup(createElement(UninstallConfirm, { slug: 'queue-probe', database: { ...PLAY_SERVER, kind: 'installed_server', name: 'aioson_app_queue_probe', engine: 'postgresql' } }));
    expect(html).toContain('data-uninstall-database="installed_server"');
  });

  it('RULE-bda-07: an external connection is said to be kept, by its host only', () => {
    const line = uninstallDatabaseLine({ ...PLAY_SERVER, kind: 'external', name: 'loja', engine: 'mysql', hostLabel: 'db.exemplo.com' }, t);
    expect(line).toEqual({ kind: 'external', text: 'O banco externo em db.exemplo.com não será apagado; o Play só deixa de usá-lo.' });

    const html = renderToStaticMarkup(
      createElement(UninstallConfirm, { slug: 'loja', database: { ...PLAY_SERVER, kind: 'external', name: 'loja', engine: 'mysql', hostLabel: 'db.exemplo.com' } }),
    );
    expect(text(html)).toContain('não será apagado');
    expect(html).not.toMatch(/mysql:\/\//);
  });

  it('an app without a database has no database line; a core that did not answer is said so', () => {
    expect(uninstallDatabaseLine({ ...PLAY_SERVER, kind: 'none' }, t)).toBeNull();
    const unknown = uninstallDatabaseLine(null, t);
    expect(unknown?.kind).toBe('unknown');
    expect(unknown?.text).toContain('Se o Play criou um banco para ele, esse banco também será apagado.');
  });

  it('AC-bda-12: a database that could not be deleted is said so — nothing else was removed and the app is stopped', () => {
    expect(uninstallErrorText({ ok: false, databaseNotRemoved: true, errorMessage: 'could not remove the app database: Access denied' }, t)).toEqual({
      text: 'Não foi possível apagar o banco do app, então nada mais foi removido. O app ficou parado; tente desinstalar de novo.',
      detail: 'could not remove the app database: Access denied',
    });
    expect(uninstallErrorText({ ok: false, errorMessage: 'pm2 unreachable' }, t)).toEqual({ text: 'pm2 unreachable' });
    expect(uninstallErrorText({ ok: false }, t)).toEqual({ text: 'falha na desinstalação' });
  });

  it('BR-bgr-27: a dump that failed says the cause and what to do, with the core detail below', () => {
    expect(uninstallErrorText({ ok: false, dumpFailed: 'disk_full', errorMessage: 'the dump of x failed (disk_full)' }, t)).toEqual({
      text: 'O dump falhou: o disco do Play está cheio. Nada foi apagado. Libere espaço e tente de novo.',
      detail: 'the dump of x failed (disk_full)',
    });
  });

  it('no browser dialog in the confirmation', () => {
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'UninstallConfirm.tsx'), 'utf8');
    expect(source).not.toMatch(/(^|[^.\w])(confirm|alert|prompt)\s*\(/);
  });
});

describe('the uninstall confirmation — the app Redis (AC-bgr-31)', () => {
  it('AC-bgr-31: names the prefix that goes to a dump and then leaves both servers', () => {
    const html = renderToStaticMarkup(
      createElement(UninstallConfirm, {
        slug: 'queue-probe',
        database: null,
        redis: { used: true, kind: 'managed', prefix: 'queue-probe:', username: 'queue-probe', keys: { cache: 0, queue: 2 }, variables: [] },
      }),
    );
    expect(html).toContain('data-uninstall-redis="managed"');
    expect(text(html)).toContain(
      'O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servidores de cache e fila.',
    );
  });

  it('an external Redis is kept; an app without Redis has no line; a core that did not answer is said so', () => {
    expect(uninstallRedisLine({ used: true, kind: 'external', prefix: 'loja:', username: 'loja', host: 'redis.exemplo.com', keys: {}, variables: [] }, t)).toEqual({
      kind: 'external',
      text: 'O Redis externo em redis.exemplo.com não será tocado; o Play só deixa de entregar a URL.',
    });
    expect(uninstallRedisLine({ used: false }, t)).toBeNull();
    expect(uninstallRedisLine(null, t)?.kind).toBe('unknown');
  });

  it('RULE-bgr-08: a Redis dump that failed says the cause; a Redis that could not be removed says nothing else was', () => {
    expect(uninstallErrorText({ ok: false, redisDumpFailed: 'server_unreachable', errorMessage: 'the dump of queue-probe: failed' }, t)).toEqual({
      text: 'O dump do Redis falhou: o servidor Redis não respondeu. Nada foi apagado. Confira o servidor em Serviços e tente de novo.',
      detail: 'the dump of queue-probe: failed',
    });
    expect(uninstallErrorText({ ok: false, redisNotRemoved: true }, t).text).toContain('Não foi possível apagar o Redis do app');
  });
});
