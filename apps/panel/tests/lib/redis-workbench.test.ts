import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32, AC-bgr-33, AC-bgr-35)
// — Dados › Redis rendered with the real pt-BR catalog: the Cache and Fila
// tabs and the prefix, the seal protected with the write controls off and
// open with them on, the keys with type and TTL, the value by type, the TTL
// and flush checks, and the empty states with the reason and the way.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../lib/redis-workbench-actions.js', () => ({}));
vi.mock('../../lib/workbench-actions.js', () => ({ getReauthModeAction: vi.fn() }));

import { RedisWorkbenchShell, hitRate, redisEmptyReason } from '../../components/features/workbench/RedisWorkbench.js';
import { RedisKeyList, ttlLabel } from '../../components/features/workbench/RedisKeyList.js';
import { RedisValuePanel, ttlProblem } from '../../components/features/workbench/RedisValuePanel.js';
import { RedisFlushDialog, flushNameMatches } from '../../components/features/workbench/RedisFlushDialog.js';
import { redisErrorText } from '../../components/features/workbench/useRedisWorkbench.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'workbench.redis' as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const OVERVIEW = {
  form: 'vps' as const,
  servers: [
    { server: 'cache' as const, installed: true, port: 6379 },
    { server: 'queue' as const, installed: true, port: 6380 },
  ],
  prefixes: [
    { prefix: 'loja:', slug: 'loja' },
    { prefix: 'queue-probe:', slug: 'queue-probe' },
  ],
  seals: {},
};

describe('Dados › Redis (AC-bgr-32, AC-bgr-33)', () => {
  it('AC-bgr-32: Cache and Fila tabs, the app prefix chosen, the seal protected and every write off', () => {
    const html = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: OVERVIEW, server: 'queue', prefix: 'queue-probe:' }));
    expect(html).toContain('data-redis-server="queue"');
    expect(html).toMatch(/<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*data-redis-tab="queue"/);
    expect(text(html)).toContain('Cache');
    expect(text(html)).toContain('Fila');
    expect(html).toMatch(/<option value="queue-probe:" selected="">queue-probe:<\/option>/);
    expect(html).toContain('data-write-seal="protected"');
    expect(text(html)).toContain('Leitura liberada. Para mudar TTL, apagar ou esvaziar, libere a escrita em queue-probe: no servidor de fila');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-redis-action="flush-prefix"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-redis-action="flush-server"/);
    expect(text(html)).toContain('Os comandos rodam com o usuário do app e só alcançam queue-probe:*');
    expect(text(html)).toContain('queue-probe:›');
  });

  it('AC-bgr-33: with the seal open on this prefix and server — the countdown, "Voltar ao protegido", the flush buttons on', () => {
    const until = new Date(Date.now() + 9 * 60_000).toISOString();
    const html = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: { ...OVERVIEW, seals: { 'queue:queue-probe:': until } }, server: 'queue', prefix: 'queue-probe:' }));
    expect(html).toContain('data-write-seal="unlocked"');
    expect(text(html)).toContain('Escrita liberada');
    expect(text(html)).toContain('Voltar ao protegido');
    expect(html).toMatch(/data-write-countdown[^>]*>0?8:5\d|data-write-countdown[^>]*>09:00/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-redis-action="flush-prefix"/);
    // the seal of another server stays apart
    const cache = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: { ...OVERVIEW, seals: { 'queue:queue-probe:': until } }, server: 'cache', prefix: 'queue-probe:' }));
    expect(cache).toContain('data-write-seal="protected"');
  });

  it('AC-bgr-32: the keys with type and TTL under the prefix, "Carregar mais" while the cursor runs', () => {
    const rows = [
      { key: 'queue-probe:bull:jobs:1', type: 'hash', ttlMs: -1 },
      { key: 'queue-probe:cache:visit', type: 'string', ttlMs: 59_000 },
    ];
    const html = renderToStaticMarkup(
      createElement(RedisKeyList, { prefix: 'queue-probe:', rows, status: 'ok', cursor: '400', filter: '', type: null, selected: 'queue-probe:cache:visit', onFilter: vi.fn(), onType: vi.fn(), onOpen: vi.fn(), onMore: vi.fn() }),
    );
    expect(text(html)).toContain('queue-probe: bull:jobs:1 hash sem TTL');
    expect(text(html)).toContain('queue-probe: cache:visit string 59 s');
    expect(html).toMatch(/aria-current="true"[^>]*data-redis-key="queue-probe:cache:visit"/);
    expect(text(html)).toContain('2 chaves · lidas por SCAN, 200 por vez');
    expect(html).toContain('data-redis-action="more"');
    const filter = html.match(/<input[^>]*data-redis-filter[^>]*>/)![0];
    expect(filter).toMatch(/autocomplete="off"/i);
    expect(filter).toMatch(/maxlength="200"/i);

    const empty = renderToStaticMarkup(createElement(RedisKeyList, { prefix: 'queue-probe:', rows: [], status: 'ok', cursor: '0', filter: '', type: null, selected: null, onFilter: vi.fn(), onType: vi.fn(), onOpen: vi.fn(), onMore: vi.fn() }));
    expect(text(empty)).toContain('Nenhuma chave com o prefixo queue-probe:');
    expect(ttlLabel(3_600_000, 'x')).toBe('1 h');
    expect(ttlLabel(2 * 86_400_000, 'x')).toBe('2 d');
  });

  it('AC-bgr-32: the value by type, its TTL and server; Editar TTL and Apagar off without the seal', () => {
    const detail = { status: 'ok' as const, data: { key: 'queue-probe:bull:jobs:1', type: 'hash', ttlMs: -1, value: { kind: 'hash' as const, entries: [['name', 'boot'], ['attemptsMade', '1']] as Array<[string, string]>, total: 600 } } };
    const locked = renderToStaticMarkup(createElement(RedisValuePanel, { detail, serverLabel: 'fila', port: 6380, unlocked: false, busy: false, onEditTtl: vi.fn(), onDelete: vi.fn() }));
    expect(text(locked)).toContain('TTL sem expiração');
    expect(text(locked)).toContain('Servidor fila · 127.0.0.1:6380');
    expect(text(locked)).toContain('name boot');
    expect(text(locked)).toContain('Mostrando 2 de 600 itens.');
    expect(locked).toMatch(/<button[^>]*disabled=""[^>]*data-redis-action="edit-ttl"/);
    expect(locked).toMatch(/<button[^>]*disabled=""[^>]*data-redis-action="delete-key"/);
    expect(text(locked)).toContain('Apagar e mudar o TTL pedem a escrita liberada no topo.');

    const open = renderToStaticMarkup(createElement(RedisValuePanel, { detail, serverLabel: 'fila', port: 6380, unlocked: true, busy: false, onEditTtl: vi.fn(), onDelete: vi.fn() }));
    expect(open).not.toMatch(/disabled=""[^>]*data-redis-action="delete-key"/);

    const big = { status: 'ok' as const, data: { key: 'queue-probe:big', type: 'string', ttlMs: 120_000, value: { kind: 'string' as const, text: 'x', size: 400 * 1024, truncated: true } } };
    expect(text(renderToStaticMarkup(createElement(RedisValuePanel, { detail: big, serverLabel: 'cache', port: 6379, unlocked: true, busy: false, onEditTtl: vi.fn(), onDelete: vi.fn() })))).toContain('Mostrando os primeiros 256 KB de 400 KB.');
  });

  it('AC-bgr-33: TTL from 1 s to 30 days; the flush names typed back; the dialogs say the dump comes first', () => {
    expect(ttlProblem('0')).toBe('invalid');
    expect(ttlProblem('2592001')).toBe('invalid');
    expect(ttlProblem('1.5')).toBe('invalid');
    expect(ttlProblem('60')).toBeNull();
    expect(flushNameMatches('prefix', 'queue-probe', 'queue-probe:')).toBe(true);
    expect(flushNameMatches('prefix', 'queue', 'queue-probe:')).toBe(false);
    expect(flushNameMatches('server', 'fila', 'redis-queue')).toBe(false);
    expect(flushNameMatches('server', ' redis-queue ', 'redis-queue')).toBe(true);

    const html = renderToStaticMarkup(
      createElement(RedisFlushDialog, { open: true, kind: 'prefix', server: 'queue', serverLabel: 'fila', prefix: 'queue-probe:', counts: { keys: 8, waiting: 3, failed: 2 }, busy: false, error: null, onClose: vi.fn(), onConfirm: vi.fn() }),
    );
    expect(text(html)).toContain('Esvaziar queue-probe: no servidor de fila?');
    expect(text(html)).toContain('Apaga as 8 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 falhos. Antes, o Play gera um dump do prefixo e guarda por 7 dias.');
    expect(text(html)).toContain('Digite queue-probe: para confirmar');
    const server = renderToStaticMarkup(
      createElement(RedisFlushDialog, { open: true, kind: 'server', server: 'cache', serverLabel: 'cache', prefix: 'queue-probe:', counts: { keys: 8 }, busy: false, error: 'O dump falhou: o disco do Play está cheio. Nada foi apagado. Libere espaço e tente de novo.', onClose: vi.fn(), onConfirm: vi.fn() }),
    );
    expect(text(server)).toContain('Digite redis-cache para confirmar');
    expect(text(server)).toContain('não só de queue-probe:');
    expect(server).toContain('data-redis-flush-error');
  });

  it('the refusals of the core in words; the cache hit rate', () => {
    expect(redisErrorText({ ok: false, code: 'write_locked' }, t)).toBe('A escrita voltou ao protegido. Libere de novo para continuar.');
    expect(redisErrorText({ ok: false, code: 'dump_failed', cause: 'disk_full' }, t)).toContain('o disco do Play está cheio');
    expect(redisErrorText({ ok: false, code: 'undo_expired' }, t)).toBe('Os 10 segundos para desfazer acabaram.');
    expect(redisErrorText({ ok: false, code: 'weird' }, t)).toBe('Não deu certo. Tente de novo.');
    expect(hitRate({ hits: 94, misses: 6 })).toBe(94);
    expect(hitRate({ hits: 0, misses: 0 })).toBeNull();
  });
});

describe('Dados › Redis without Redis (AC-bgr-35, BR-bgr-20)', () => {
  it('AC-bgr-35: a VPS without Redis names Serviços; an old VPS says to run install.sh; the image has no way; no app yet', () => {
    const none = { ...OVERVIEW, servers: OVERVIEW.servers.map((row) => ({ server: row.server, installed: false })) };
    expect(redisEmptyReason(none)).toBe('vps');
    const vps = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: none, server: 'cache', prefix: null }));
    expect(text(vps)).toContain('Este Play ainda não tem Redis');
    expect(vps).toMatch(/href="\/services"[^>]*data-redis-action="services"|data-redis-action="services"[^>]*href="\/services"/);

    const legacy = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: { ...none, form: 'legacy_vps' }, server: 'cache', prefix: null }));
    expect(text(legacy)).toContain('Rode o install.sh de novo');
    expect(legacy).not.toContain('data-redis-action="services"');

    const image = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: { ...none, form: 'image' }, server: 'cache', prefix: null }));
    expect(text(image)).toContain('Esta instância não tem Redis');
    expect(image).not.toContain('data-redis-action="services"');

    const noApps = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: { ...OVERVIEW, prefixes: [] }, server: 'cache', prefix: null }));
    expect(text(noApps)).toContain('Nenhum app usa Redis ainda');

    const down = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: none, server: 'cache', prefix: null, unavailable: true }));
    expect(text(down)).toContain('Não foi possível ler os servidores Redis agora');
    expect(text(down)).not.toContain('Este Play ainda não tem Redis');
  });

  it('one server missing: its tab says so with the way to Serviços', () => {
    const half = { ...OVERVIEW, servers: [OVERVIEW.servers[0]!, { server: 'queue' as const, installed: false }] };
    const html = renderToStaticMarkup(createElement(RedisWorkbenchShell, { overview: half, server: 'queue', prefix: 'queue-probe:' }));
    expect(text(html)).toContain('O Redis Fila não está instalado');
    expect(html).toContain('data-redis-empty="server"');
  });

  it('no browser dialog in the Redis workbench', () => {
    for (const file of ['RedisWorkbench.tsx', 'RedisKeyList.tsx', 'RedisValuePanel.tsx', 'RedisConsole.tsx', 'RedisFlushDialog.tsx', 'useRedisWorkbench.ts']) {
      const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'workbench', file), 'utf8');
      expect(source, file).not.toMatch(/(^|[^.\w])(confirm|alert|prompt)\s*\(/);
    }
  });
});
