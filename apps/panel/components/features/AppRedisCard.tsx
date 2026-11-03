import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Layers } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import type { AppRedisStatusView } from '../../lib/app-redis-actions.js';

// bancos-gerenciados (CAP-bgr-card-app, AC-bgr-44) — the "Redis do app" card,
// right under "Banco do app": the prefix, the ACL user, the keys on each
// server, the names of the four variables and "Abrir no Redis"; an external
// Redis names its host; an app without Redis says so and why. The core's
// answer carries no URL nor password, so the card cannot show one.

export interface AppRedisCardProps {
  /** What the core answered; `null` when it did not answer. */
  status: AppRedisStatusView | null;
}

/** "Abrir no Redis": the Redis workbench on the app's prefix. */
export function redisWorkbenchHref(prefix: string): string {
  return `/workbench/redis?prefix=${encodeURIComponent(prefix.replace(/:$/, ''))}`;
}

export function AppRedisCard({ status }: AppRedisCardProps) {
  const t = useTranslations('apps.detail.redis');

  return (
    <Card className="scroll-mt-4" data-app-redis-card data-kind={!status ? 'unavailable' : status.used ? status.kind : 'none'}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Layers className="h-4 w-4" aria-hidden="true" />
          {t('title')}
          {status?.used && (
            <span className="rounded-full border border-product/40 px-2 py-0.5 text-xs font-normal text-product" data-app-redis-origin={status.kind}>
              {t(`origin.${status.kind}`)}
            </span>
          )}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!status ? (
          <p className="text-sm text-muted">{t('unavailable')}</p>
        ) : !status.used ? (
          <div data-state="empty">
            <p className="text-sm font-medium">{t('emptyTitle')}</p>
            <p className="mt-1 text-sm text-muted">{t('emptyBody')}</p>
          </div>
        ) : (
          <>
            <dl className="space-y-1.5 text-sm">
              <Row label={t('fields.prefix')} value={`${status.prefix}*`} mono />
              {status.kind === 'managed' ? (
                <>
                  <Row label={t('fields.user')} value={t('userValue', { user: status.username })} mono />
                  <Row label={t('fields.keys')} value={keysSummary(status.keys, t)} />
                </>
              ) : (
                <Row label={t('fields.server')} value={t('external', { host: status.host ?? '?' })} />
              )}
              <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-x-4 max-[479px]:grid-cols-1 max-[479px]:gap-y-1">
                <dt className="text-muted">{t('fields.variables')}</dt>
                <dd>
                  <ul className="flex flex-wrap gap-1.5" data-app-redis-variables>
                    {status.variables.map((name) => (
                      <li key={name}>
                        <code className="break-all rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-xs">{name}</code>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
            {status.kind === 'managed' && (
              <div className="flex justify-end">
                <Link
                  href={redisWorkbenchHref(status.prefix)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-card px-3 text-xs font-semibold text-fg hover:border-border-hover hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
                  data-app-redis-action="workbench"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('openWorkbench')}
                </Link>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** "N no cache · M na fila", with "?" for a server that did not answer. */
export function keysSummary(keys: { cache?: number; queue?: number }, t: (key: string, values?: Record<string, string | number>) => string): string {
  return t('keysSummary', { cache: keys.cache ?? '?', queue: keys.queue ?? '?' });
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-x-4">
      <dt className="text-muted">{label}</dt>
      <dd className={mono ? 'truncate font-mono text-xs' : 'truncate'}>{value}</dd>
    </div>
  );
}
