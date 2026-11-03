import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../../lib/db.js';
import { queryCall } from '../../../../../lib/internal-api.js';
import type { AppWorker } from '../../../../../lib/background-actions.js';
import { AppBackgroundSection } from '../../../../../components/features/background/AppLimitsDrawer.js';
import { AppWorkersTab } from '../../../../../components/features/background/AppWorkersTab.js';

// play-vivo Phase 4 (CAP-pv-app-workers) — the Workers sub-route of an app:
// the tab strip, then the Workers tab (AC-pv-39, AC-pv-42). "Limits" leads to
// the Schedules sub-route, where its drawer lives.

export default async function AppWorkersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [app, t, workers] = await Promise.all([
    prisma.app.findUnique({ where: { slug }, select: { slug: true, version: true, status: true } }),
    getTranslations('apps.detail'),
    queryCall<AppWorker[]>('appWorkers.list', { slug }),
  ]);
  if (!app) notFound();

  return (
    <div className="space-y-6">
      <header>
        <Link href={`/apps/${encodeURIComponent(app.slug)}`} className="inline-flex items-center text-sm text-muted hover:text-fg">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {app.slug}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{app.slug}</h1>
        <p className="text-sm text-muted">{t('statusLine', { version: app.version, status: app.status })}</p>
      </header>
      <AppBackgroundSection
        slug={app.slug}
        appName={app.slug}
        active="workers"
        counts={workers.ok ? { workers: workers.data.length } : undefined}
      >
        <AppWorkersTab
          slug={app.slug}
          appName={app.slug}
          initialWorkers={workers.ok ? workers.data : undefined}
          initialError={workers.ok ? undefined : workers.errorMessage}
        />
      </AppBackgroundSection>
    </div>
  );
}
