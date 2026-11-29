'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Play, Square, RotateCw, FileText, Settings as SettingsIcon } from 'lucide-react';
import Link from 'next/link';
import { Button } from '../ui/button.js';
import {
  startAppAction,
  stopAppAction,
  restartAppAction,
} from '../../lib/app-actions.js';
import type { AppStatusCardStatus } from './AppStatusCard.js';
import { BackgroundConfirmDialog } from './background/BackgroundConfirmDialog.js';

export type AppLifecycleAction = 'start' | 'stop' | 'restart';
export function appActionConfirmCopy(action: AppLifecycleAction, slug: string, t: (key: string, values?: Record<string, string>) => string) {
  return { title: t(`confirm.${action}.title`, { slug }), consequence: t(`confirm.${action}.consequence`), confirmLabel: t(action), destructive: action === 'stop' };
}

// Phase 3 (panel-ui-core, slice 32) — per-app actions.
// AC-PUC-07: Start, Stop, Restart, View Logs, Edit .env, Uninstall.
// Uninstall vive em UninstallConfirm.tsx (typed-confirm modal separado).
//
// State machine UI gates (alinhado BR-RC-03 slice 13 do core):
//   start enabled iff status in {stopped, error}
//   stop  enabled iff status === running
//   restart enabled iff status === running
// Outras transitions ficam server-side rejection com mensagem clara
// (state-machine.ts retorna invalid_transition audit metadata).

export interface AppActionsMenuProps {
  slug: string;
  status: AppStatusCardStatus;
}

export function AppActionsMenu({ slug, status }: AppActionsMenuProps) {
  const t = useTranslations('apps.actions');
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<AppLifecycleAction | null>(null);

  const canStart = status === 'stopped' || status === 'error';
  const canStop = status === 'running';
  const canRestart = status === 'running';

  const fire = (
    action: (slug: string) => Promise<{ ok: boolean; errorMessage?: string }>,
  ) => {
    setError(null);
    setPending(true);
    void action(slug)
      .then((result) => { if (!result.ok) setError(result.errorMessage ?? t('actionFailed')); })
      .catch(() => setError(t('actionFailed')))
      .finally(() => setPending(false));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!canStart || isPending}
          onClick={() => setConfirmation('start')}
        >
          <Play className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          {t('start')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!canStop || isPending}
          onClick={() => setConfirmation('stop')}
        >
          <Square className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          {t('stop')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!canRestart || isPending}
          onClick={() => setConfirmation('restart')}
        >
          <RotateCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          {t('restart')}
        </Button>
        <Link href={`/apps/${slug}/logs`}>
          <Button variant="ghost" size="sm">
            <FileText className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            {t('logs')}
          </Button>
        </Link>
        <Link href={`/apps/${slug}/env`}>
          <Button variant="ghost" size="sm">
            <SettingsIcon className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            {t('editEnv')}
          </Button>
        </Link>
      </div>
      {confirmation && (
        <BackgroundConfirmDialog
          open
          {...appActionConfirmCopy(confirmation, slug, t)}
          pending={isPending}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            const action = { start: startAppAction, stop: stopAppAction, restart: restartAppAction }[confirmation];
            setConfirmation(null);
            fire(action);
          }}
        />
      )}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
