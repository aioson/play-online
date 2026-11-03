'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { getAppWorkerLogsAction } from '../../../lib/background-actions.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';

// play-vivo Phase 4 (CAP-pv-app-workers, AC-pv-39) — the last lines of one
// worker in a modal. The Workers tab opens it from "Logs" and "Needs you"
// opens it from "View logs" on a worker stopped by a crash loop. The lines
// come from the core (`appWorkers.logs`), read again on "Refresh".

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type WorkerLogsLoader = (slug: string, name: string) => Promise<InternalApiResult<unknown>>;

/**
 * The lines of whatever `appWorkers.logs` returns: a text, a list of lines,
 * or an object carrying either under `lines`, `text` or `output`.
 */
export function workerLogLines(data: unknown): string[] {
  if (typeof data === 'string') return data === '' ? [] : data.replace(/\r?\n$/, '').split(/\r?\n/);
  if (Array.isArray(data)) return data.map((line) => (typeof line === 'string' ? line : JSON.stringify(line)));
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    for (const key of ['lines', 'text', 'output']) {
      if (key in record) return workerLogLines(record[key]);
    }
  }
  return [];
}

export type WorkerLogsView =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; lines: string[] };

/** Reads the logs once and never throws: a failure becomes an error view. */
export async function loadWorkerLogs(slug: string, name: string, load: WorkerLogsLoader): Promise<WorkerLogsView> {
  try {
    const result = await load(slug, name);
    return result.ok ? { kind: 'ready', lines: workerLogLines(result.data) } : { kind: 'error', message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', message: cause instanceof Error ? cause.message : String(cause) };
  }
}

export function WorkerLogsBody({ view, t }: { view: WorkerLogsView; t: Translate }) {
  if (view.kind === 'loading') {
    return (
      <p className="mt-4 text-sm text-secondary" data-state="logs-loading" aria-busy="true">
        {t('logs.loading')}
      </p>
    );
  }
  if (view.kind === 'error') {
    return (
      <p role="alert" className="mt-4 text-sm text-danger" data-state="logs-error">
        {t('logs.error', { message: view.message })}
      </p>
    );
  }
  if (view.lines.length === 0) {
    return (
      <p className="mt-4 text-sm text-secondary" data-state="logs-empty">
        {t('logs.empty')}
      </p>
    );
  }
  return (
    <pre
      className="mt-4 max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-sm bg-bg p-3 font-mono text-xs text-fg"
      data-testid="worker-logs"
    >
      {view.lines.join('\n')}
    </pre>
  );
}

export interface WorkerLogsDialogProps {
  open: boolean;
  slug: string;
  /** The worker whose lines are shown; null keeps the dialog closed. */
  name: string | null;
  onClose: () => void;
  /** Test seam; the production path reads `appWorkers.logs`. */
  load?: WorkerLogsLoader;
}

export function WorkerLogsDialog({ open, slug, name, onClose, load = getAppWorkerLogsAction }: WorkerLogsDialogProps) {
  const t = useTranslations('background.workers') as Translate;
  const [view, setView] = useState<WorkerLogsView>({ kind: 'loading' });

  const read = useCallback(async () => {
    if (!name) return;
    setView({ kind: 'loading' });
    setView(await loadWorkerLogs(slug, name, load));
  }, [slug, name, load]);

  useEffect(() => {
    if (open && name) void read();
  }, [open, name, read]);

  return (
    <Dialog open={open && name !== null} onClose={onClose} labelledBy="worker-logs-title" className="max-w-[720px]">
      <DialogTitle id="worker-logs-title">{name ?? ''}</DialogTitle>
      <DialogDescription>{t('logs.subtitle')}</DialogDescription>
      <WorkerLogsBody view={view} t={t} />
      <DialogFooter>
        <Button type="button" variant="ghost" data-act="logs-refresh" onClick={() => void read()} disabled={view.kind === 'loading'}>
          {t('logs.refresh')}
        </Button>
        <Button type="button" variant="secondary" data-act="logs-close" onClick={onClose}>
          {t('logs.close')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
