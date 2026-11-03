'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import type { RedisKeyRowView } from '../../../lib/redis-workbench-actions.js';
import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — the keys of the
// prefix on this server: filter by text (applied 300 ms after typing) and by
// type, each key with its type and time to live, "Carregar mais" while the
// SCAN cursor is not over. The list shows the key without the prefix, which
// the column's title already names.

export const REDIS_TYPES = ['string', 'hash', 'list', 'set', 'zset', 'stream'] as const;

/** A time to live in the owner's words: "sem TTL", seconds, minutes, hours or days. */
export function ttlLabel(ttlMs: number, noTtl: string): string {
  if (ttlMs < 0) return noTtl;
  const seconds = Math.ceil(ttlMs / 1000);
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h`;
  return `${Math.floor(seconds / 86_400)} d`;
}

export function RedisKeyList({
  prefix,
  rows,
  status,
  cursor,
  filter,
  type,
  selected,
  onFilter,
  onType,
  onOpen,
  onMore,
}: {
  prefix: string;
  rows: RedisKeyRowView[];
  status: 'loading' | 'ok' | 'failed';
  cursor: string;
  filter: string;
  type: string | null;
  selected: string | null;
  onFilter: (value: string) => void;
  onType: (value: string | null) => void;
  onOpen: (key: string) => void;
  onMore: () => void;
}) {
  const t = useTranslations('workbench.redis.keys');
  const searchId = useId();
  const typeId = useId();
  const [text, setText] = useState(filter);

  useEffect(() => setText(filter), [filter]);
  useEffect(() => {
    if (text === filter) return;
    const timer = setTimeout(() => onFilter(text), 300);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps -- apply what was typed, once

  const filtered = filter.trim() !== '' || type !== null;

  return (
    <div className="flex min-w-0 flex-col border-r border-border max-[899px]:border-b max-[899px]:border-r-0" data-redis-keys data-state={status}>
      <div className="flex flex-wrap gap-3 border-b border-border p-3">
        <div className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1">
          <label htmlFor={searchId} className="text-xs font-medium text-secondary">
            {t('search')}
          </label>
          <input
            id={searchId}
            type="search"
            inputMode="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-9 rounded border border-border bg-bg px-2 font-mono text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
            data-redis-filter
          />
        </div>
        <div className="flex w-28 flex-col gap-1">
          <label htmlFor={typeId} className="text-xs font-medium text-secondary">
            {t('type')}
          </label>
          <select
            id={typeId}
            value={type ?? ''}
            onChange={(e) => onType(e.target.value || null)}
            className="h-9 rounded border border-border bg-bg px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
            data-redis-type
          >
            <option value="">{t('allTypes')}</option>
            {REDIS_TYPES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {status === 'loading' && rows.length === 0 ? (
        <p className="p-4 text-sm text-muted" role="status">
          {t('loading')}
        </p>
      ) : status === 'failed' && rows.length === 0 ? (
        <p className="p-4 text-sm text-danger" role="alert">
          {t('failed')}
        </p>
      ) : rows.length === 0 ? (
        filtered ? (
          <p className="p-4 text-sm text-muted" data-state="empty">
            {t('noMatch')}
          </p>
        ) : (
          <div className="p-4" data-state="empty" data-redis-keys-empty>
            <p className="text-sm font-semibold">{t('emptyTitle', { prefix })}</p>
            <p className="mt-1 text-sm text-muted">{t('emptyBody')}</p>
          </div>
        )
      ) : (
        <>
          <ul className="max-h-[420px] overflow-y-auto" aria-label={t('listLabel')}>
            {rows.map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  onClick={() => onOpen(row.key)}
                  aria-current={selected === row.key ? 'true' : undefined}
                  className={cn(
                    'grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3 border-b border-border px-3 py-2 text-left hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus max-[899px]:min-h-11',
                    selected === row.key && 'bg-info/10',
                  )}
                  data-redis-key={row.key}
                >
                  <span className="truncate font-mono text-[13px]">
                    <span className="text-muted">{prefix}</span>
                    {row.key.slice(prefix.length)}
                  </span>
                  <span className="font-mono text-xs text-secondary">{row.type}</span>
                  <span className="font-mono text-xs text-muted">{ttlLabel(row.ttlMs, t('noTtl'))}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <p className="text-xs text-muted" data-redis-key-count={rows.length}>
              {t('count', { count: rows.length })}
            </p>
            {cursor !== '0' && (
              <Button size="sm" variant="secondary" onClick={onMore} disabled={status === 'loading'} className="max-[899px]:min-h-11" data-redis-action="more">
                {t('more')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
