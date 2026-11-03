import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-bancada-redis, RULE-bgr-15, RULE-bgr-17,
// AC-bgr-34) — the Redis console in the panel: every refusal of the core has
// its words in both languages (KEYS points at SCAN), FLUSHDB/FLUSHALL turn
// into the confirmation of emptying the server, the answers keep redis-cli's
// form, the prompt names the prefix, and nothing opens a system shell.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const read = (locale: string) => JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8')) as Record<string, unknown>;
const messages = read('pt-BR');

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../lib/redis-workbench-actions.js', () => ({}));
vi.mock('../../lib/workbench-actions.js', () => ({ getReauthModeAction: vi.fn() }));

import { RedisConsole } from '../../components/features/workbench/RedisConsole.js';
import { consoleReplyLine } from '../../components/features/workbench/useRedisWorkbench.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'workbench.redis' as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

const REFUSALS = ['empty', 'too_long', 'unbalanced_quotes', 'reserved', 'keys', 'not_allowed', 'outside_prefix', 'write_locked', 'arguments'] as const;

describe('the Redis console (AC-bgr-34)', () => {
  it('AC-bgr-34: every refusal has its words in pt-BR and en; KEYS suggests SCAN; CONFIG is refused by name', () => {
    for (const locale of ['pt-BR', 'en']) {
      const refused = ((read(locale)['workbench'] as Record<string, unknown>)['redis'] as { console: { refused: Record<string, string> } }).console.refused;
      for (const code of REFUSALS) expect(refused[code], `${locale} ${code}`).toBeTruthy();
    }
    expect(consoleReplyLine({ outcome: 'refused', code: 'keys', command: 'KEYS', hint: 'scan' }, 'queue-probe:', t)).toEqual({ text: '(recusado) KEYS não roda pela bancada. Use SCAN.', tone: 'refused', confirmFlush: false });
    expect(consoleReplyLine({ outcome: 'refused', code: 'reserved', command: 'CONFIG' }, 'queue-probe:', t).text).toBe('(recusado) CONFIG não roda pela bancada.');
    expect(consoleReplyLine({ outcome: 'refused', code: 'outside_prefix', command: 'GET' }, 'queue-probe:', t).text).toBe('(recusado) a chave está fora do prefixo queue-probe:');
    expect(consoleReplyLine({ outcome: 'refused', code: 'write_locked', command: 'DEL' }, 'queue-probe:', t).text).toBe('(recusado) DEL escreve. Libere a escrita no topo para rodar.');
  });

  it('AC-bgr-34: FLUSHDB and FLUSHALL open the confirmation of emptying the server; answers keep redis-cli\'s form', () => {
    expect(consoleReplyLine({ outcome: 'confirm_flush' }, 'queue-probe:', t)).toEqual({ text: 'Abrindo a confirmação de esvaziar o servidor.', tone: 'info', confirmFlush: true });
    expect(consoleReplyLine({ outcome: 'output', text: '(integer) 42', error: false }, 'queue-probe:', t)).toEqual({ text: '(integer) 42', tone: 'output', confirmFlush: false });
    expect(consoleReplyLine({ outcome: 'output', text: '(error) WRONGTYPE …', error: true }, 'queue-probe:', t).tone).toBe('error');
  });

  it('the prompt names the prefix; the history shows each command with its answer; the field is no credential', () => {
    const html = renderToStaticMarkup(
      createElement(RedisConsole, {
        prefix: 'queue-probe:',
        lines: [
          { id: 1, command: 'TTL queue-probe:x', text: '(integer) 120', tone: 'output' as const },
          { id: 2, command: 'CONFIG GET maxmemory', text: '(recusado) CONFIG não roda pela bancada.', tone: 'refused' as const },
        ],
        onRun: vi.fn(),
      }),
    );
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-redis-console-line="output"');
    expect(html).toContain('data-redis-console-line="refused"');
    expect(html.replace(/<[^>]+>/g, '')).toContain('queue-probe:› TTL queue-probe:x');
    const input = html.match(/<input[^>]*data-redis-console-input[^>]*>/)![0];
    expect(input).toMatch(/autocomplete="off"/i);
    expect(input).toMatch(/spellcheck="false"/i);
    expect(input).toMatch(/maxlength="500"/i);
    expect(input).toContain('aria-label="Comando Redis"');
  });

  it('RULE-bgr-17: nothing in the panel\'s Redis console reaches a system shell', () => {
    for (const file of ['RedisConsole.tsx', 'useRedisWorkbench.ts']) {
      const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'workbench', file), 'utf8');
      expect(source, file).not.toMatch(/child_process|exec\(|spawn\(/);
    }
    const actions = readFileSync(join(PANEL_ROOT, 'lib', 'redis-workbench-actions.ts'), 'utf8');
    expect(actions).not.toMatch(/child_process|exec\(|spawn\(/);
  });
});
