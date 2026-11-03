'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Clock, Trash2 } from 'lucide-react';

import type { RedisKeyDetailView, RedisValueView } from '../../../lib/redis-workbench-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { confirmActions, useArmed } from '../AppDatabaseDialogs.js';
import { formatSize } from '../services/server-labels.js';
import { ttlLabel } from './RedisKeyList.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32, AC-bgr-33,
// RULE-bgr-14) — the key opened: its type, TTL and server, the value by type
// (text up to 256 KB, collections up to 500 items, with the full size), and
// "Editar TTL" / "Apagar chave", off without the seal. Both open a
// design-system modal: the TTL field checks 1 s to 30 days beside it; delete
// says the value is kept 10 s for "Desfazer".

export const MAX_TTL_SECONDS = 2_592_000;

/** The TTL field's problem, if any: a whole number from 1 to 2592000. */
export function ttlProblem(value: string): 'invalid' | null {
  if (!/^\d{1,7}$/.test(value.trim())) return 'invalid';
  const seconds = Number(value);
  return seconds >= 1 && seconds <= MAX_TTL_SECONDS ? null : 'invalid';
}

function shown(value: RedisValueView): number {
  switch (value.kind) {
    case 'hash':
    case 'zset':
    case 'stream':
      return value.entries.length;
    case 'list':
      return value.items.length;
    case 'set':
      return value.members.length;
    default:
      return 0;
  }
}

function ValueBody({ value }: { value: RedisValueView }) {
  const t = useTranslations('workbench.redis.value');
  const pre = 'max-h-[320px] overflow-auto whitespace-pre-wrap break-all rounded-sm border border-border bg-bg p-3 font-mono text-[13px]';
  switch (value.kind) {
    case 'string':
      return (
        <div className="flex flex-col gap-1">
          <pre className={pre} data-redis-value="string">
            {value.text}
          </pre>
          {value.truncated && <p className="text-xs text-muted">{t('truncated', { size: formatSize(value.size) })}</p>}
        </div>
      );
    case 'hash':
    case 'zset':
      return (
        <div className="max-h-[320px] overflow-auto rounded-sm border border-border">
          <table className="w-full text-left text-[13px]" data-redis-value={value.kind}>
            <thead className="bg-subtle text-xs text-secondary">
              <tr>
                <th scope="col" className="px-3 py-1.5 font-medium">
                  {value.kind === 'hash' ? t('field') : t('member')}
                </th>
                <th scope="col" className="px-3 py-1.5 font-medium">
                  {value.kind === 'hash' ? t('valueColumn') : t('score')}
                </th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {value.entries.map(([left, right], index) => (
                <tr key={`${index}-${left}`} className="border-t border-border align-top">
                  <td className="break-all px-3 py-1.5">{left}</td>
                  <td className="break-all px-3 py-1.5">{String(right)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'list':
    case 'set':
      return (
        <ol className={`${pre} list-none`} data-redis-value={value.kind}>
          {(value.kind === 'list' ? value.items : value.members).map((item, index) => (
            <li key={`${index}-${item}`}>
              <span className="text-muted">{index + 1}) </span>
              {item}
            </li>
          ))}
        </ol>
      );
    case 'stream':
      return (
        <ol className={`${pre} list-none`} data-redis-value="stream">
          {value.entries.map((entry) => (
            <li key={entry.id}>
              <span className="text-muted">{entry.id}</span> {entry.fields.map(([k, v]) => `${k}=${v}`).join(' ')}
            </li>
          ))}
        </ol>
      );
    default:
      return <p className="text-sm text-muted">{t('missing')}</p>;
  }
}

export function RedisValuePanel({
  detail,
  serverLabel,
  port,
  unlocked,
  busy,
  onEditTtl,
  onDelete,
}: {
  detail: { status: 'idle' | 'loading' | 'ok' | 'failed'; data?: RedisKeyDetailView };
  serverLabel: string;
  port: number | null;
  unlocked: boolean;
  busy: boolean;
  onEditTtl: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('workbench.redis.value');

  if (detail.status === 'idle') {
    return (
      <div className="p-5" data-redis-detail="idle">
        <p className="text-sm font-semibold">{t('chooseTitle')}</p>
        <p className="mt-1 text-sm text-muted">{t('chooseBody')}</p>
      </div>
    );
  }
  if (detail.status === 'loading') {
    return (
      <p className="p-5 text-sm text-muted" role="status" data-redis-detail="loading">
        {t('loading')}
      </p>
    );
  }
  if (detail.status === 'failed' || !detail.data) {
    return (
      <p className="p-5 text-sm text-danger" role="alert" data-redis-detail="failed">
        {t('failed')}
      </p>
    );
  }
  const data = detail.data;
  const total = 'total' in data.value ? data.value.total : null;
  return (
    <div className="flex min-w-0 flex-col gap-3 p-4" data-redis-detail="ok" data-redis-detail-key={data.key}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-all font-mono text-[13px] font-semibold">{data.key}</h3>
        <span className="rounded-full border border-product/40 px-2 py-0.5 font-mono text-xs text-product">{data.type}</span>
      </div>
      <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
        <dt className="text-muted">{t('ttl')}</dt>
        <dd className="font-mono" data-redis-ttl={data.ttlMs}>
          {data.ttlMs < 0 ? t('noExpiry') : `${Math.ceil(data.ttlMs / 1000)} s (${ttlLabel(data.ttlMs, '')})`}
        </dd>
        <dt className="text-muted">{t('server')}</dt>
        <dd>
          {serverLabel}
          {port ? ` · 127.0.0.1:${port}` : ''}
        </dd>
      </dl>
      <ValueBody value={data.value} />
      {total !== null && total > shown(data.value) && <p className="text-xs text-muted">{t('items', { shown: shown(data.value), total })}</p>}
      {data.value.kind !== 'missing' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={onEditTtl} disabled={!unlocked || busy} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="edit-ttl">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('editTtl')}
          </Button>
          <Button size="sm" variant="danger" onClick={onDelete} disabled={!unlocked || busy} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="delete-key">
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('delete')}
          </Button>
        </div>
      )}
      {!unlocked && data.value.kind !== 'missing' && <p className="text-xs text-muted">{t('needsSeal')}</p>}
    </div>
  );
}

/** "Editar TTL": seconds from 1 to 2592000, or no expiry; the error beside the field. */
export function RedisTtlDialog({
  open,
  keyName,
  ttlMs,
  busy,
  error,
  onClose,
  onSave,
}: {
  open: boolean;
  keyName: string;
  ttlMs: number;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (seconds: number | null) => void;
}) {
  const t = useTranslations('workbench.redis.ttl');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const [value, setValue] = useState('');
  const [none, setNone] = useState(false);
  const [checked, setChecked] = useState(false);
  const isArmed = useArmed(open);

  useEffect(() => {
    if (!open) return;
    setValue(ttlMs > 0 ? String(Math.ceil(ttlMs / 1000)) : '3600');
    setNone(false);
    setChecked(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- fill once per opening

  const problem = none ? null : ttlProblem(value);
  const fieldError = checked && problem ? t('invalid') : error;
  const actions = confirmActions({ onClose, onConfirm: () => onSave(none ? null : Number(value)) }, { busy, allowed: problem === null, isArmed });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <form
        data-redis-dialog="ttl"
        onSubmit={(e) => {
          e.preventDefault();
          setChecked(true);
          actions.confirm();
        }}
      >
        <DialogTitle id={titleId}>{t('title', { key: keyName })}</DialogTitle>
        <label htmlFor={inputId} className="mt-4 block text-sm font-medium">
          {t('label')}
        </label>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_TTL_SECONDS}
          step={1}
          autoComplete="off"
          value={value}
          disabled={none || busy}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setChecked(true)}
          aria-invalid={Boolean(fieldError)}
          aria-describedby={fieldError ? `${helpId} ${errorId}` : helpId}
          className={`mt-1 block w-full rounded border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${fieldError ? 'border-danger' : 'border-border'}`}
          data-redis-ttl-input
        />
        <p id={helpId} className="mt-1 text-xs text-muted">
          {t('help')}
        </p>
        {fieldError && (
          <p id={errorId} className="mt-1 text-sm text-danger" data-redis-ttl-error>
            {fieldError}
          </p>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={none} onChange={(e) => setNone(e.target.checked)} disabled={busy} data-redis-ttl-none />
          {t('none')}
        </label>
        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={busy} data-redis-confirm="ttl">
            {busy ? t('saving') : t('save')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

/** "Apagar chave": the key goes now, kept 10 s for "Desfazer". */
export function RedisDeleteDialog({
  open,
  keyName,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  keyName: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('workbench.redis.delete');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const isArmed = useArmed(open);
  const actions = confirmActions({ onClose, onConfirm }, { busy, isArmed });
  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-redis-dialog="delete">
        <DialogTitle id={titleId} className="break-all">
          {t('title', { key: keyName })}
        </DialogTitle>
        <DialogDescription>{t('text')}</DialogDescription>
        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" size="sm" onClick={actions.confirm} disabled={busy} data-redis-confirm="delete">
            {busy ? t('deleting') : t('confirm')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
