'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Circle, CircleAlert } from 'lucide-react';

import { appRestoreStatus, startAppRestore, type DatabaseCopy, type RestoreProgress } from '../../../lib/app-container-db-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import type { useCopyMessages } from './AppDatabaseCopies.js';
import { ReauthDialog, type ReauthError } from './ReauthDialog.js';

const STEPS = ['copy', 'stop', 'restore', 'start'] as const;

interface Props {
  databaseKey: string;
  databaseName: string;
  app: string;
  copy: DatabaseCopy;
  date: string;
  mode: 'totp' | 'password';
  formatCopyFailure: ReturnType<typeof useCopyMessages>['failure'];
  onClose: () => void;
  onComplete: () => void;
}

export function RestoreDialog({ databaseKey, databaseName, app, copy, date, mode, formatCopyFailure, onClose, onComplete }: Props) {
  const t = useTranslations('workbench.appDatabases.restore');
  const title = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReauthError | null>(null);
  const [notice, setNotice] = useState('');
  const [operationId, setOperationId] = useState<string | null>(null);
  const [progress, setProgress] = useState<RestoreProgress | null>(null);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const complete = useRef(onComplete);
  useEffect(() => { complete.current = onComplete; }, [onComplete]);

  useEffect(() => {
    if (!operationId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      const status = await appRestoreStatus(databaseKey, id).catch(() => null);
      if (!active) return;
      setStatusUnavailable(status === null);
      if (status === 'closed') {
        setProgress({ state: 'failed', steps: [], result: null });
        complete.current();
        return;
      }
      if (status) setProgress(status);
      if (!status || status.state === 'running') timer = setTimeout(() => void poll(id), status ? 400 : 1500);
      else complete.current();
    }
    void poll(operationId);
    return () => { active = false; clearTimeout(timer); };
  }, [databaseKey, operationId]);

  async function confirm(input: { typedName: string; secret: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const result = await startAppRestore(databaseKey, copy.id, input);
      if (result.ok) setOperationId(result.operationId);
      else if (result.reason === 'limited') setError({ kind: 'limited', until: result.until });
      else if (result.reason === 'typed_name' || result.reason === 'invalid' || result.reason === 'aioson_com_unavailable') {
        setError({ kind: result.reason });
      } else if (result.reason === 'forbidden') setNotice(t('ownerOnly'));
      else if (result.reason === 'backup_not_found') setNotice(t('missingCopy'));
      else if (result.reason === 'disk_low' || result.reason === 'operation_busy') setNotice(formatCopyFailure(result));
      else setNotice(formatCopyFailure({ ok: false, reason: result.reason === 'memory_low' || result.reason === 'database_unavailable' ? result.reason : 'failed' }));
    } catch {
      setNotice(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!operationId) return (
    <ReauthDialog open danger sixDigitCode title={t('title', { app, date })} confirmName={databaseName} mode={mode}
      busy={busy} error={error} submitLabel={t('action')} onClose={onClose} onSubmit={input => void confirm(input)}>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-secondary" data-restore-warnings>
        <li>{t('replace', { app, date })}</li>
        <li>{t('safetyCopy')}</li>
        <li>{t('downtime')}</li>
        <li>{t('playCopies')}</li>
      </ul>
      {notice && <p role="alert" className="mt-3 text-sm text-danger">{notice}</p>}
    </ReauthDialog>
  );

  const phase = progress?.state ?? 'running';
  const done = phase !== 'running';
  const result = progress?.result;
  const message = result?.code === 'disk_low' && result.needed !== undefined && result.available !== undefined
    ? formatCopyFailure({ ok: false, reason: 'disk_low', needed: result.needed, available: result.available })
    : t(phase === 'succeeded' ? 'success' : result?.outcome ?? 'failed', {
      app, selected: result?.selected ?? copy.file, before: result?.before ?? '',
    });
  const current = progress?.steps.find(step => step.state === 'running')?.id;
  return (
    <Dialog open labelledBy={title} onClose={done ? onClose : () => undefined} className="border-danger/45">
      <DialogTitle id={title}>{t(phase === 'running' ? 'runningTitle' : phase === 'succeeded' ? 'doneTitle' : 'failedTitle', { app })}</DialogTitle>
      <ol className="my-4 space-y-2 text-sm" aria-busy={!done} data-restore-steps>
        {STEPS.map(id => {
          const state = progress?.steps.find(step => step.id === id)?.state ?? 'pending';
          const Icon = state === 'done' ? Check : state === 'failed' ? CircleAlert : Circle;
          return <li key={id} aria-current={current === id ? 'step' : undefined} data-restore-step={id} data-state={state}
            className={`flex items-center gap-2 ${state === 'running' ? 'font-semibold text-fg' : state === 'failed' ? 'text-danger' : 'text-secondary'}`}>
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />{t(`steps.${id}`)}
          </li>;
        })}
      </ol>
      {done ? <p className="break-words text-sm" role={phase === 'succeeded' ? 'status' : 'alert'} data-restore-result={phase}>{message}</p>
        : <p role="status" className="text-sm text-secondary">
          {statusUnavailable ? t('waiting') : current ? t(`steps.${current}`) : t('starting')}
        </p>}
      {done && <DialogFooter><Button type="button" autoFocus onClick={onClose}>{t('close')}</Button></DialogFooter>}
    </Dialog>
  );
}
