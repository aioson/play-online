import Link from 'next/link';
import { Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import { AppLauncherTile } from '../../../components/features/AppLauncherTile.js';
import { AppsAutoRefresh } from '../../../components/features/AppsAutoRefresh.js';

export default async function AppsPage() {
  const t = await getTranslations('apps');
  const apps = await prisma.app.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      ports: { where: { processName: 'default' }, take: 1 },
      domains: {
        where: { removedAt: null },
        orderBy: { boundAt: 'desc' },
        take: 1,
      },
    },
  });

  return (
    <>
      <AppsAutoRefresh />
      <div className="space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold">{t('title')}</h1>
            <p className="mt-0.5 text-sm text-muted">
              {apps.length} app{apps.length !== 1 ? 's' : ''}
            </p>
          </div>
          <Link
            href="/install"
            className="flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Instalar app
          </Link>
        </header>

        {apps.length === 0 ? (
          <div className="flex min-h-[24rem] items-center justify-center">
            <div className="max-w-md rounded-md border border-border bg-card p-8 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Plus className="h-8 w-8" />
              </div>
              <h2 className="text-lg font-semibold">{t('empty.title')}</h2>
              <p className="mt-2 text-sm text-muted">{t('empty.body')}</p>
              <Link
                href="/install"
                className="mt-4 inline-flex items-center gap-1.5 rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-fg"
              >
                {t('empty.primaryCta')}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {apps.map((app) => (
              <AppLauncherTile
                key={app.slug}
                slug={app.slug}
                version={app.version}
                status={app.status}
                port={app.ports[0]?.port ?? null}
                domain={app.domains[0]?.hostname ?? null}
              />
            ))}

            {/* Add app tile */}
            <Link
              href="/install"
              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-hover bg-transparent p-5 text-muted transition-colors hover:border-primary hover:bg-card hover:text-primary"
            >
              <Plus className="h-8 w-8" />
              <span className="mt-2 text-xs font-medium">Novo app</span>
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
