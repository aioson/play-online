'use client';

import { useTranslations } from 'next-intl';
import { RotateCw } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import type { JobStepView, JobViewModel } from '../../../lib/db-server-actions.js';
import { Button } from '../../ui/button.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-21, RULE-bgr-23, BR-bgr-04) —
// the progress of a server job: the request to the helper, the wait for a
// busy `apt`, the package, the start, the encrypted credential and the proof
// login, ending in "<engine> <version> instalado e no ar". A failure says why,
// with "Tentar de novo"; an interruption by a restart of the Play says so. Used
// by Serviços and, from Phase 5, by the install wizard and the app card.

type Translate = (key: string, values?: Record<string, string | number>) => string;
type StepTone = 'done' | 'now' | 'wait' | 'failed';

const ORDER: JobStepView[] = ['requested', 'apt_wait', 'package', 'starting', 'securing', 'proof', 'done'];

/** The lines the progress shows, each with its tone: the past done, the current one live. */
export function progressLines(job: JobViewModel, engine: string, version: string | null, t: Translate): Array<{ step: JobStepView; text: string; tone: StepTone }> {
  // A job just asked for has no status line yet (the helper writes its first
  // one a moment later): it reads as requested instead of an empty list.
  const pending = job.steps.length === 0 && (job.state === 'requested' || job.state === 'apt_wait' || job.state === 'running');
  const seen = pending ? [{ step: 'requested' as const, at: job.createdAt, detail: '' }] : job.steps.filter((line) => line.step !== 'failed');
  const lines = seen.map((line, index): { step: JobStepView; text: string; tone: StepTone } => {
    const last = index === seen.length - 1;
    const tone: StepTone = last && job.state !== 'succeeded' ? (line.step === 'apt_wait' ? 'wait' : 'now') : 'done';
    return { step: line.step, text: stepText(line.step, line.detail, engine, version, job.operation, t), tone };
  });
  if (job.state === 'failed' || job.state === 'interrupted') {
    lines.push({ step: 'failed', text: job.state === 'interrupted' ? t('progress.interrupted') : t('progress.failed', { reason: job.error?.message ?? '' }), tone: 'failed' });
  }
  return lines.sort((a, b) => (a.tone === 'failed' ? 1 : b.tone === 'failed' ? -1 : ORDER.indexOf(a.step) - ORDER.indexOf(b.step)));
}

function stepText(step: JobStepView, detail: string, engine: string, version: string | null, operation: JobViewModel['operation'], t: Translate): string {
  switch (step) {
    case 'requested':
      return t('progress.requested');
    case 'apt_wait':
      return t('progress.aptWait');
    case 'package':
      // the helper names only the package; empty = a Redis instance stopped, the package stays for the other
      if (operation === 'install') return t('progress.package', { detail });
      return detail ? t('progress.packageRemove', { detail }) : t('progress.packageStays');
    case 'starting':
      return t('progress.starting', { detail });
    case 'securing':
      return t('progress.securing');
    case 'proof':
      return t('progress.proof');
    case 'done':
      return operation === 'install' ? t('progress.installed', { engine, version: version ?? '' }) : t(`progress.done.${operation}`);
    default:
      return detail;
  }
}

const TONE: Record<StepTone, string> = {
  done: 'bg-success',
  now: 'bg-product motion-safe:animate-pulse',
  wait: 'bg-warning motion-safe:animate-pulse',
  failed: 'bg-danger',
};

export function ServerInstallProgress({ job, engine, version, busy, onRetry }: { job: JobViewModel; engine: string; version: string | null; busy?: boolean; onRetry: () => void }) {
  const t = useTranslations('services.servers');
  // The wizard and the card have no row with the version: the job carries it.
  const lines = progressLines(job, engine, version ?? job.version ?? null, t);
  const ended = job.state === 'failed' || job.state === 'interrupted';
  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3" aria-busy={!ended && job.state !== 'succeeded'} data-server-job={job.state} data-server-job-id={job.id}>
      <ul className="flex flex-col gap-1.5 text-[13px]" aria-live="polite">
        {lines.map((line, index) => (
          <li key={`${index}-${line.step}`} className="flex items-start gap-2" data-job-step={line.step} data-job-tone={line.tone}>
            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', TONE[line.tone])} aria-hidden="true" />
            <span className={line.tone === 'failed' ? 'text-danger' : line.tone === 'done' ? 'text-secondary' : 'text-fg'}>{line.text}</span>
          </li>
        ))}
      </ul>
      {ended && (
        <div>
          <Button size="sm" variant="secondary" onClick={onRetry} disabled={busy} className="gap-1.5 max-[899px]:min-h-11" data-server-action="retry">
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('progress.retry')}
          </Button>
        </div>
      )}
    </div>
  );
}
