'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { copyDownloadUrl, deleteRemovedCopy, type RemovedCopyView } from '../../../lib/app-container-db-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { useCopyMessages } from './AppDatabaseCopies.js';

export function RemovedCopiesList({ entries, isOwner }: { entries: RemovedCopyView[]; isOwner: boolean }) {
  const t = useTranslations('workbench.removedCopies');
  const { size, date } = useCopyMessages();
  const [rows, setRows] = useState(entries);
  const [selected, setSelected] = useState<RemovedCopyView | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  async function download(id: string, name: string) {
    const url = await copyDownloadUrl({ id, name });
    if (url) window.location.assign(url); else setError(t('failed'));
  }
  function confirm() {
    if (!selected || typed !== selected.label) return;
    start(async () => {
      if (!await deleteRemovedCopy(selected.id, typed)) { setError(t('failed')); return; }
      setRows(current => current.filter(row => row.id !== selected.id));
      setSelected(null);
    });
  }
  return <section className="space-y-4" data-removed-copies>
    {!selected && error && <p role="alert">{error}</p>}
    {!isOwner && <p className="text-sm text-muted">{t('ownerOnly')}</p>}
    {rows.length === 0 && <p>{t('empty')}</p>}
    <ul className="divide-y divide-border">{rows.map(row => <li className="space-y-2 py-4" key={row.id} data-copy-slug={row.slug}>
      <div className="flex flex-wrap items-baseline gap-4"><strong>{row.label}</strong>
        <time dateTime={row.createdAt}>{date(row.createdAt)}</time><span>{size(row.bytes)}</span>
        {isOwner && <Button className="ml-auto" size="sm" variant="secondary" onClick={() => { setSelected(row); setTyped(''); setError(''); }}>{t('delete')}</Button>}</div>
      {row.files.map(file => <div className="flex items-center gap-3 text-sm" key={file.name}>
        <span>{file.name}</span><span>{size(file.bytes)}</span>
        <Button size="sm" variant="secondary" aria-label={t('downloadFile', { name: file.name })} onClick={() => void download(row.id, file.name)}>{t('download')}</Button>
      </div>)}
    </li>)}</ul>
    {selected && <Dialog open onClose={() => { if (!busy) setSelected(null); }} labelledBy="removed-copy-title">
      <div className="space-y-4 p-5"><DialogTitle id="removed-copy-title">{t('confirmTitle', { app: selected.label })}</DialogTitle>
        <DialogDescription>{t('warning')}</DialogDescription>
        <label className="block text-sm">{t('typeName', { slug: selected.label })}
          <input className="mt-1 block w-full rounded-sm border border-border bg-card p-2" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} /></label>
        {error && <p role="alert">{error}</p>}
        <DialogFooter><Button variant="secondary" disabled={busy} onClick={() => setSelected(null)}>{t('cancel')}</Button>
          <Button variant="danger" disabled={typed !== selected.label || busy} onClick={confirm}>{t('confirm')}</Button></DialogFooter>
      </div></Dialog>}
  </section>;
}
