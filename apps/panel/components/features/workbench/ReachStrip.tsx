'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Check, Lock, Minus } from 'lucide-react';

import type { CatalogDatabaseView } from '../../../lib/workbench-actions.js';

export function useAppDatabaseDetails(database: CatalogDatabaseView) {
  const t = useTranslations('workbench.appDatabases');
  const tEngine = useTranslations('workbench.engines');
  const format = useFormatter();
  const size = database.sizeBytes;
  return {
    app: database.appLabel ?? database.appSlug ?? database.name,
    engine: [tEngine(database.engine), database.version].filter(Boolean).join(' '),
    size: size == null ? t('sizeUnknown') : format.number(size / (1024 * 1024), {
      style: 'unit', unit: 'megabyte', maximumFractionDigits: 1,
    }),
    state: t(`state.${database.state ?? 'unreachable'}`),
  };
}

export function ReachStrip({ state }: { state: 'stopped' | 'preparing' | 'ready' | 'unreachable' }) {
  const t = useTranslations('workbench.appDatabases');
  const vpsText = { stopped: 'stopped', preparing: 'preparing', ready: 'internalReady', unreachable: 'unavailable' } as const;
  const lanes = [
    { label: t('internet'), text: t('closed'), icon: Lock },
    { label: t('insideVps'), text: t(vpsText[state]), icon: state === 'ready' ? Check : Minus },
    { label: t('desktop'), text: t(state === 'ready' || state === 'preparing' ? 'ssh' : 'unavailable'), icon: state === 'ready' ? Check : Minus },
  ];
  return (
    <div className="grid grid-cols-3 divide-x divide-border rounded-sm border border-border bg-subtle @max-[899px]:grid-cols-1 @max-[899px]:divide-x-0 @max-[899px]:divide-y" aria-label={t('reach')} data-workbench-reach>
      {lanes.map(({ label, text, icon: Icon }) => (
        <div key={label} className="min-w-0 px-3 py-2">
          <p className="font-mono text-xs uppercase tracking-wide text-muted">{label}</p>
          <p className="mt-1 flex items-start gap-1.5 text-xs text-secondary">
            <Icon className="h-3.5 w-3.5 shrink-0 text-product" aria-hidden="true" />{text}
          </p>
        </div>
      ))}
    </div>
  );
}
