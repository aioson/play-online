'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';
import type { ConsoleLine } from './useRedisWorkbench.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, RULE-bgr-15, RULE-bgr-17,
// AC-bgr-34) — the console: the prompt names the prefix the keys are relative
// to, the answers come back like redis-cli, the refusals say why (KEYS points
// at SCAN), FLUSHDB/FLUSHALL open the confirmation of emptying the server.
// The policy runs in the core; this only shows it. Nothing here opens a
// system shell.

const TONE: Record<ConsoleLine['tone'], string> = {
  output: 'text-fg',
  error: 'text-danger',
  refused: 'text-danger',
  info: 'text-warning',
};

export function RedisConsole({ prefix, lines, onRun, disabled = false }: { prefix: string; lines: ConsoleLine[]; onRun: (command: string) => void; disabled?: boolean }) {
  const t = useTranslations('workbench.redis.console');
  const inputId = useId();
  const [command, setCommand] = useState('');
  const output = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [lines.length]);

  return (
    <section className="border-t border-border" aria-labelledby={`${inputId}-label`} data-redis-console>
      <p id={`${inputId}-label`} className="px-4 pb-2 pt-3 font-mono text-xs uppercase tracking-wider text-muted">
        {t('label')}
      </p>
      <pre ref={output} className="mx-4 max-h-[240px] overflow-auto whitespace-pre-wrap break-all rounded-sm border border-border bg-bg p-3 font-mono text-[13px]" aria-live="polite" data-redis-console-output>
        {lines.length === 0 ? (
          <span className="text-muted">{t('intro', { prefix })}</span>
        ) : (
          lines.map((line) => (
            <span key={line.id} className="block" data-redis-console-line={line.tone}>
              <span className="text-muted">{prefix}›</span> {line.command}
              {'\n'}
              <span className={cn(TONE[line.tone])}>{line.text}</span>
            </span>
          ))
        )}
      </pre>
      <form
        className="flex items-center gap-2 p-4"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (!command.trim()) return;
          onRun(command);
          setCommand('');
        }}
      >
        <span className="font-mono text-[13px] text-muted" aria-hidden="true">
          {prefix}›
        </span>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={500}
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={t('placeholder')}
          aria-label={t('input')}
          disabled={disabled}
          className="h-9 min-w-0 flex-1 rounded border border-border bg-bg px-2 font-mono text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
          data-redis-console-input
        />
        <Button type="submit" size="sm" variant="secondary" disabled={disabled || !command.trim()} className="max-[899px]:min-h-11" data-redis-action="console-send">
          {t('send')}
        </Button>
      </form>
    </section>
  );
}
