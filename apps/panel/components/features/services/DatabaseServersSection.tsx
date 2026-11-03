'use client';

import { useTranslations } from 'next-intl';

import type { HelperKeyView, ServerKeyView } from '../../../lib/db-server-actions.js';
import { ToastProvider } from '../../ui/toast.js';
import { ReauthDialog } from '../workbench/ReauthDialog.js';
import { DatabaseServerRow } from './DatabaseServerRow.js';
import { ServerAttention } from './ServerAttention.js';
import { ServerDetailDrawer } from './ServerDetailDrawer.js';
import { InstallServerDialog, MaxmemoryDialog, RestartServerDialog, UninstallServerDialog } from './ServerDialogs.js';
import { serverName } from './server-labels.js';
import { useDbServers, type DbServersInitial } from './useDbServers.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, AC-bgr-20 to
// AC-bgr-25, AC-bgr-42) — Serviços' database servers: "Pede atenção" first
// when something needs it, then the servers in rows (the panel's own, the
// ones the Play installs), the detail drawer and the decisions. On the image
// and the hosted instance the section says installing servers is a VPS thing;
// on a VPS from before this feature, to run install.sh again (RULE-bgr-11).

export function DatabaseServersSection({ initial }: { initial: DbServersInitial }) {
  return (
    <ToastProvider>
      <Servers initial={initial} />
    </ToastProvider>
  );
}

function Servers({ initial }: { initial: DbServersInitial }) {
  const t = useTranslations('services.servers');
  const bench = useDbServers(initial);
  const helperKey = (key: ServerKeyView) => (key === 'panel' ? null : (key as HelperKeyView));
  const act = (key: ServerKeyView, run: (key: HelperKeyView) => void) => {
    const helper = helperKey(key);
    if (helper) run(helper);
  };

  return (
    <>
      <ServerAttention
        signals={bench.signals}
        rows={bench.servers}
        onRestart={(key) => act(key, (helper) => bench.open({ kind: 'restart', key: helper }))}
        onLogs={(key) => {
          bench.openDetail(key);
          bench.loadLog(key);
        }}
        onDetail={bench.openDetail}
      />
      <section className="rounded-md border border-border bg-card" data-server-section data-install-form={bench.installForm}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-base font-semibold">{t('title')}</h2>
          <span className="text-xs text-muted">{t('subtitle')}</span>
        </div>
        {bench.installForm !== 'vps' && (
          <p className="border-b border-border bg-subtle px-4 py-2.5 text-sm text-secondary" data-server-form-note={bench.installForm}>
            {t(`form.${bench.installForm === 'image' ? 'image' : 'legacy'}`)}
          </p>
        )}
        <div role="table" aria-label={t('title')}>
          <div role="row" className="grid grid-cols-[minmax(0,2fr)_8rem_6rem_minmax(0,2fr)_auto] gap-3 border-b border-border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted max-[899px]:hidden">
            <span role="columnheader">{t('columns.server')}</span>
            <span role="columnheader">{t('columns.state')}</span>
            <span role="columnheader">{t('columns.version')}</span>
            <span role="columnheader">{t('columns.usage')}</span>
            <span role="columnheader" className="sr-only">
              {t('columns.actions')}
            </span>
          </div>
          {bench.servers.map((row) => (
            <DatabaseServerRow
              key={row.key}
              row={row}
              busy={bench.busy}
              onInstall={() => act(row.key, (helper) => bench.open({ kind: 'install', key: helper }))}
              onRestart={() => act(row.key, (helper) => bench.open({ kind: 'restart', key: helper }))}
              onDetail={() => bench.openDetail(row.key)}
              onRetry={() => act(row.key, (helper) => (row.job?.operation === 'install' ? bench.install(helper) : bench.open({ kind: 'restart', key: helper })))}
            />
          ))}
        </div>
      </section>
      <Decisions bench={bench} />
    </>
  );
}

function Decisions({ bench }: { bench: ReturnType<typeof useDbServers> }) {
  const t = useTranslations('services.servers');
  const dialog = bench.dialog;
  const row = dialog ? bench.rowOf(dialog.key) : null;
  const detailKey = bench.detail?.row.key;
  return (
    <>
      <ServerDetailDrawer
        detail={bench.detail}
        log={bench.log}
        busy={bench.busy}
        onClose={bench.closeDetail}
        onLogs={() => detailKey && bench.loadLog(detailKey)}
        onRestart={() => detailKey && detailKey !== 'panel' && bench.open({ kind: 'restart', key: detailKey })}
        onUninstall={() => detailKey && detailKey !== 'panel' && bench.open({ kind: 'uninstall', key: detailKey })}
        onChangePassword={() => detailKey && detailKey !== 'panel' && void bench.openPassword(detailKey)}
        onMaxmemory={() => detailKey && detailKey !== 'panel' && bench.open({ kind: 'maxmemory', key: detailKey })}
      />
      <InstallServerDialog row={dialog?.kind === 'install' ? row : null} busy={bench.busy} onClose={bench.close} onConfirm={() => dialog && bench.install(dialog.key)} />
      <RestartServerDialog row={dialog?.kind === 'restart' ? row : null} busy={bench.busy} onClose={bench.close} onConfirm={() => dialog && bench.restart(dialog.key)} />
      <UninstallServerDialog row={dialog?.kind === 'uninstall' ? row : null} busy={bench.busy} error={bench.error} onClose={bench.close} onConfirm={(input) => dialog && bench.uninstall(dialog.key, input)} />
      <MaxmemoryDialog
        row={dialog?.kind === 'maxmemory' ? row : null}
        currentMb={bench.detail?.maxmemoryMb ?? null}
        busy={bench.busy}
        error={bench.error}
        onClose={bench.close}
        onConfirm={(mb) => dialog && bench.setMaxmemory(dialog.key, mb)}
      />
      <ReauthDialog
        open={dialog?.kind === 'password'}
        title={t('password.title', { name: row ? serverName(row, t) : '' })}
        text={t('password.text')}
        submitLabel={t('password.submit')}
        mode={dialog?.kind === 'password' ? dialog.mode : 'password'}
        busy={bench.busy}
        error={bench.reauthError}
        onClose={bench.close}
        onSubmit={({ secret }) => dialog && bench.changePassword(dialog.key, secret)}
      />
    </>
  );
}
