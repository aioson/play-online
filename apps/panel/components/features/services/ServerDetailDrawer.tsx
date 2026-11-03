'use client';

import { useId } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';

import type { ServerDetailView } from '../../../lib/db-server-actions.js';
import { Button } from '../../ui/button.js';
import { Drawer } from '../../ui/drawer.js';
import { serverName } from './server-labels.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-20, AC-bgr-22) — the detail
// of a server: package, where it listens (127.0.0.1 only), data folder, the
// administrator credential (encrypted in the Play's database, never shown),
// the Redis cap with "Ajustar teto", the apps bound to it, and its recent log.
// The panel's own server says why it is never stopped nor removed here.

export type LogLoad = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; text: string } | { status: 'error'; message: string };

export function ServerDetailDrawer({
  detail,
  log,
  busy,
  onClose,
  onLogs,
  onRestart,
  onUninstall,
  onChangePassword,
  onMaxmemory,
}: {
  detail: ServerDetailView | null;
  log: LogLoad;
  busy: boolean;
  onClose: () => void;
  onLogs: () => void;
  onRestart: () => void;
  onUninstall: () => void;
  onChangePassword: () => void;
  onMaxmemory: () => void;
}) {
  const t = useTranslations('services.servers');
  const titleId = useId();
  const row = detail?.row;
  const panel = row?.key === 'panel';
  const has = (action: string) => Boolean(row?.actions.includes(action as never));
  return (
    <Drawer
      open={detail !== null}
      onClose={onClose}
      labelledBy={titleId}
      closeLabel={t('close')}
      title={<span id={titleId}>{row ? serverName(row, t) : ''}</span>}
      context={detail?.listen ? t('drawer.context', { listen: detail.listen }) : t('drawer.contextNone')}
      footer={
        row && !panel ? (
          <div className="flex flex-wrap justify-end gap-2">
            {has('change_password') && (
              <Button variant="secondary" onClick={onChangePassword} disabled={busy} className="max-[899px]:min-h-11" data-server-action="change-password">
                {t('actions.changePassword')}
              </Button>
            )}
            {has('restart') && (
              <Button variant="secondary" onClick={onRestart} disabled={busy} className="max-[899px]:min-h-11" data-server-action="restart-from-drawer">
                {t('actions.restart')}
              </Button>
            )}
            {has('uninstall') && (
              <Button variant="danger" onClick={onUninstall} disabled={busy} className="max-[899px]:min-h-11" data-server-action="uninstall">
                {t('actions.uninstall')}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {detail && row && (
        <div className="flex flex-col gap-4" data-server-drawer={row.key}>
          <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">{t('drawer.package')}</dt>
            <dd className="font-mono text-xs">{detail.packageName ? `${detail.packageName}${row.version ? ` ${row.version}` : ''}` : (row.version ?? '—')}</dd>
            <dt className="text-muted">{t('drawer.listen')}</dt>
            <dd className="font-mono text-xs">{detail.listen ? t('drawer.listenLocal', { listen: detail.listen }) : '—'}</dd>
            <dt className="text-muted">{t('drawer.data')}</dt>
            <dd className="font-mono text-xs [overflow-wrap:anywhere]">{detail.dataDir ?? '—'}</dd>
            {!panel && (
              <>
                <dt className="text-muted">{t('drawer.admin')}</dt>
                <dd data-server-credential={detail.credentialEncrypted ? 'encrypted' : 'none'}>{detail.credentialEncrypted ? t('drawer.adminEncrypted') : t('drawer.adminNone')}</dd>
              </>
            )}
            {row.engine === 'redis' && (
              <>
                <dt className="text-muted">{t('drawer.cap')}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{detail.maxmemoryMb ? `${detail.maxmemoryMb} MB` : '—'}</span>
                  {has('set_maxmemory') && (
                    <Button size="sm" variant="ghost" onClick={onMaxmemory} disabled={busy} className="max-[899px]:min-h-11" data-server-action="set-maxmemory">
                      {t('actions.setMaxmemory')}
                    </Button>
                  )}
                </dd>
              </>
            )}
            <dt className="text-muted">{t('drawer.apps')}</dt>
            <dd>
              {row.apps.length === 0
                ? t('drawer.noApps')
                : row.apps.map((slug, index) => (
                    <span key={slug}>
                      {index > 0 && ', '}
                      <Link href={`/apps/${slug}`} className="text-primary-ink underline-offset-2 hover:underline">
                        {slug}
                      </Link>
                    </span>
                  ))}
            </dd>
          </dl>
          {panel && (
            <p className="flex items-start gap-2 rounded-sm border border-border bg-subtle px-3 py-2 text-sm" data-server-panel-note>
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-protected" aria-hidden="true" />
              <span>
                <b className="block">{t('drawer.panelTitle')}</b>
                <span className="text-secondary">{t('drawer.panelText')}</span>
              </span>
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-secondary">{t('drawer.log')}</span>
              {has('logs') && (
                <Button size="sm" variant="ghost" onClick={onLogs} disabled={log.status === 'loading'} className="max-[899px]:min-h-11" data-server-action="logs">
                  {log.status === 'ready' ? t('drawer.logReload') : t('actions.logs')}
                </Button>
              )}
            </div>
            {log.status === 'ready' ? (
              <pre className="max-h-64 overflow-auto rounded-sm border border-border bg-subtle p-3 font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap" data-server-log>
                {log.text.trim() || t('drawer.logEmpty')}
              </pre>
            ) : log.status === 'loading' ? (
              <p className="text-xs text-muted">{t('drawer.logLoading')}</p>
            ) : log.status === 'error' ? (
              <p className="text-xs text-danger">{log.message}</p>
            ) : null}
          </div>
        </div>
      )}
    </Drawer>
  );
}
