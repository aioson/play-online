import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';

import { cn } from '../../../lib/cn.js';

// bancos-gerenciados — the bands of the "Banco de dados" step: ready (vivo),
// a decision to make (aviso), an install running (produto), a failure
// (perigo). The database and the Redis blocks share them.

const BANNER = {
  vivo: 'border-success/40 bg-success/[0.06]',
  aviso: 'border-warning/45 bg-warning/[0.06]',
  produto: 'border-product/45 bg-product/[0.06]',
  perigo: 'border-danger/45 bg-danger/[0.06]',
} as const;

export function StepBanner({ tone, title, body, state, children }: { tone: keyof typeof BANNER; title: string; body?: React.ReactNode; state?: string; children?: React.ReactNode }) {
  const Icon = tone === 'vivo' ? CheckCircle2 : tone === 'produto' ? Download : AlertTriangle;
  return (
    <div className={cn('rounded-md border px-4 py-3', BANNER[tone])} data-state={state} {...(tone === 'perigo' ? { role: 'alert' } : {})} {...(state === 'loading' ? { 'aria-busy': true } : {})}>
      <p className="flex items-start gap-2 text-sm font-semibold">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone === 'vivo' ? 'text-success' : tone === 'perigo' ? 'text-danger' : tone === 'produto' ? 'text-product' : 'text-warning')} aria-hidden="true" />
        <span>{title}</span>
      </p>
      {body && <p className="mt-1 pl-6 text-sm text-secondary">{body}</p>}
      {children && <div className="mt-3 pl-6">{children}</div>}
    </div>
  );
}
