import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import { AppStatusCard, type CertStatusCode } from '../../../components/features/AppStatusCard.js';
import { AppsAutoRefresh } from '../../../components/features/AppsAutoRefresh.js';
import { AppsEmptyState } from '../../../components/features/EmptyState.js';

// Phase 3 (panel-ui-core, slice 31) — Apps dashboard.
// AC-PUC-06: lista todos apps via prisma direct query (ports + runtime +
// domains include); status live com auto-refresh 5s via router.refresh()
// (architect D3-3 polling default).
// AC-PUC-15: 0 apps → AppsEmptyState com primary CTA pro install wizard.
//
// Server Component — sem `'use client'`. Data fetch acontece server-side
// a cada navegação E a cada router.refresh() (AppsAutoRefresh).

export default async function AppsPage() {
  const t = await getTranslations('apps');
  const apps = await prisma.app.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      ports: { where: { processName: 'default' }, take: 1 },
      runtime: true,
      domains: {
        where: { removedAt: null },
        orderBy: { boundAt: 'desc' },
        take: 1,
      },
    },
  });

  if (apps.length === 0) {
    return (
      <>
        <AppsAutoRefresh />
        <AppsEmptyState />
      </>
    );
  }

  return (
    <>
      <AppsAutoRefresh />
      <div className="space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">{t('title')}</h1>
          <span className="text-sm text-muted">{apps.length} apps</span>
        </header>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((app) => {
            const port = app.ports[0]?.port ?? null;
            const domain = app.domains[0] ?? null;
            return (
              <AppStatusCard
                key={app.slug}
                slug={app.slug}
                version={app.version}
                status={app.status}
                port={port}
                lastStartedAt={app.lastStartedAt}
                domain={
                  domain
                    ? {
                        hostname: domain.hostname,
                        scheme: domain.scheme,
                        certStatus: normalizeCertStatus(domain.certStatus),
                        expiresAt: domain.expiresAt,
                      }
                    : null
                }
              />
            );
          })}
        </div>
      </div>
    </>
  );
}

// Prisma client returns the enum tagged with the DB hyphen form (via @map).
// We normalize to the JS-friendly underscore form expected by AppStatusCard.
function normalizeCertStatus(value: string): CertStatusCode {
  switch (value) {
    case 'http-only-fallback':
      return 'http_only_fallback';
    case 'pending':
    case 'issued':
    case 'failed':
    case 'removed':
      return value;
    default:
      return 'pending';
  }
}
