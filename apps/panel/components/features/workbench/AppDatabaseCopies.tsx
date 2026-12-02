'use client';

import { useEffect, useState, useTransition } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { copyDownloadUrl, createAppCopy, listAppCopies, type DatabaseCopy } from '../../../lib/app-container-db-actions.js';
import { Button } from '../../ui/button.js';

export function useCopyMessages() {
  const t = useTranslations('workbench.appDatabases.copies');
  const format = useFormatter();
  const size = (bytes: number) => format.number(bytes < 1048576 ? bytes : bytes / 1048576, {
    style: 'unit', unit: bytes < 1048576 ? 'byte' : 'megabyte', maximumFractionDigits: 1,
  });
  function failure(result: Extract<Awaited<ReturnType<typeof createAppCopy>>, { ok: false }>) {
    if (result.reason === 'disk_low') return t('disk_low', { needed: size(result.needed), available: size(result.available) });
    if (result.reason === 'operation_busy') return t('operation_busy', { operation: t(`operations.${result.operation}`) });
    return t(result.reason);
  }
  return { t, size, failure, date: (at: string) => format.dateTime(new Date(at), { dateStyle: 'short', timeStyle: 'short' }) };
}

export function AppDatabaseCopies({ databaseKey, running }: { databaseKey: string; running: boolean }) {
  const { t, size, failure, date } = useCopyMessages();
  const [rows, setRows] = useState<DatabaseCopy[] | null>(null);
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  useEffect(() => {
    let active = true;
    void listAppCopies(databaseKey).then(data => {
      if (active) { setRows(data); setError(data ? '' : t('failed')); }
    });
    return () => { active = false; };
  }, [databaseKey, t]);
  function create() {
    setError('');
    start(async () => {
      const result = await createAppCopy(databaseKey);
      if (!result.ok) { setError(failure(result)); return; }
      const updated = await listAppCopies(databaseKey);
      if (updated) setRows(updated); else setError(t('failed'));
    });
  }
  async function download(id: string) {
    const url = await copyDownloadUrl({ databaseKey, id });
    if (url) window.location.assign(url); else setError(t('failed'));
  }
  return <section className="space-y-4 p-4" aria-busy={busy} data-app-copies>
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t('tab')}</h3>
      <Button size="sm" disabled={busy || !running} onClick={create}>{t('create')}</Button></div>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">{t('working')}</p>}
    {!running && <p role="status">{t('stopped')}</p>}
    {rows === null && !error && <p role="status">{t('loading')}</p>}
    {rows?.length === 0 && <p>{t('empty')}</p>}
    <ul className="divide-y divide-border">{rows?.map(row => <li key={row.id} className="flex flex-wrap items-center gap-4 py-3 text-sm">
      <time dateTime={row.createdAt}>{date(row.createdAt)}</time><span>{t(`reasons.${row.reason}`)}</span><span>{size(row.bytes)}</span>
      <Button className="ml-auto" size="sm" variant="secondary" onClick={() => void download(row.id)}>{t('download')}</Button>
    </li>)}</ul>
  </section>;
}
