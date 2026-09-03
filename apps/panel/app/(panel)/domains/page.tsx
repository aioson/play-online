import Link from 'next/link';
import { Globe, ExternalLink, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '../../../components/ui/card.js';
import { EmptyState } from '../../../components/features/EmptyState.js';
import { AppsAutoRefresh } from '../../../components/features/AppsAutoRefresh.js';

// Phase 3 (panel-ui-core, slice 35) — cross-app Domains overview.
// Read-only v1: bind/unbind happen via CLI (`play-online domain-add` /
// `domain-rm`) or the per-app detail page (Phase 2 wiring). This page
// aggregates active app_domains across every app so the operator sees the
// full TLS surface in one place — cert health, expiries, HTTP-only
// fallbacks all visible at a glance.

export const dynamic = 'force-dynamic';

// Prisma maps the underscore identifier to the hyphenated DB literal via
// `@map("http-only-fallback")` (slice 16 schema). The JS API always returns
// the underscore form, so we match on that here.
type CertStatusCode =
  | 'pending'
  | 'issued'
  | 'failed'
  | 'http_only_fallback'
  | 'removed';

// Color tokens for the cert status pill. Display text comes from i18n
// (see `domains.cert.*` keys) and is resolved in the page render.
const CERT_TONES: Record<
  Exclude<CertStatusCode, 'removed'>,
  { dot: string; label: string }
> = {
  issued: { dot: 'bg-success', label: 'text-success' },
  pending: { dot: 'bg-primary animate-pulse', label: 'text-primary-ink' },
  failed: { dot: 'bg-danger', label: 'text-danger' },
  http_only_fallback: { dot: 'bg-warning', label: 'text-warning' },
};

export default async function DomainsPage() {
  const [domains, t] = await Promise.all([
    prisma.appDomain.findMany({
      where: { removedAt: null },
      orderBy: { boundAt: 'desc' },
      include: { app: { select: { slug: true, status: true } } },
    }),
    getTranslations('domains'),
  ]);

  if (domains.length === 0) {
    return (
      <>
        <AppsAutoRefresh />
        <EmptyState
          title={t('empty.title')}
          body={t('empty.body')}
          primaryCta={{ href: '/domains/connect', label: t('empty.primaryCta') }}
          secondaryCta={{
            href: 'https://aioson.com/docs/play-online/domains',
            label: t('empty.secondaryCta'),
            external: true,
          }}
        />
      </>
    );
  }

  const counts = {
    total: domains.length,
    issued: domains.filter((d) => d.certStatus === 'issued').length,
    fallback: domains.filter((d) => d.certStatus === 'http_only_fallback').length,
    failed: domains.filter((d) => d.certStatus === 'failed').length,
    pending: domains.filter((d) => d.certStatus === 'pending').length,
  };

  return (
    <>
      <AppsAutoRefresh />
      <div className="space-y-4">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{t('title')}</h1>
            <p className="text-sm text-muted">{t('subtitle')}</p>
          </div>
          <div className="flex items-baseline gap-4">
            <span className="text-sm text-muted">{t('activeCount', { count: counts.total })}</span>
            <Link
              href="/domains/connect"
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('connectCta')}
            </Link>
          </div>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t('stats.issued')} value={counts.issued} tone="success" />
          <Stat label={t('stats.fallback')} value={counts.fallback} tone="warning" />
          <Stat label={t('stats.pending')} value={counts.pending} tone="primary" />
          <Stat label={t('stats.failed')} value={counts.failed} tone="danger" />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="h-4 w-4" aria-hidden="true" />
              {t('table.title')}
            </CardTitle>
            <CardDescription>{t('table.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {domains.map((d) => {
                const status = d.certStatus as CertStatusCode;
                const tone = status !== 'removed' ? CERT_TONES[status] : null;
                const certLabel =
                  status !== 'removed' ? t(`cert.${status}`) : null;
                const expires = d.expiresAt
                  ? d.expiresAt.toISOString().slice(0, 10)
                  : null;
                return (
                  <li
                    key={d.id.toString()}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <a
                        href={`${d.scheme}://${d.hostname}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-sm hover:text-primary-ink"
                      >
                        {d.scheme}://{d.hostname}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <div className="text-xs text-muted">
                        {t('table.boundTo')}{' '}
                        <Link
                          href={`/apps/${d.app.slug}`}
                          className="font-mono hover:text-fg"
                        >
                          {d.app.slug}
                        </Link>
                        {' · '}
                        {d.certChallenge ?? t('table.noChallenge')}
                        {expires && <> · {t('table.expires', { date: expires })}</>}
                      </div>
                    </div>
                    {tone && certLabel && (
                      <span
                        className={`inline-flex items-center gap-2 text-xs font-medium ${tone.label}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${tone.dot}`}
                          aria-hidden="true"
                        />
                        {certLabel}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'success' | 'warning' | 'primary' | 'danger';
}) {
  const toneClass = {
    success: 'text-success',
    warning: 'text-warning',
    primary: 'text-primary-ink',
    danger: 'text-danger',
  }[tone];
  return (
    <div className="rounded border border-border bg-muted/5 p-3">
      <div className={`text-2xl font-semibold ${toneClass}`}>
        {value.toLocaleString()}
      </div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </div>
  );
}
