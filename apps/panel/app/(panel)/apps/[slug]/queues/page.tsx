import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../../lib/db.js';
import { queryCall } from '../../../../../lib/internal-api.js';
import type { AppQueue } from '../../../../../lib/background-actions.js';
import { AppBackgroundSection } from '../../../../../components/features/background/AppLimitsDrawer.js';
import { AppQueuesTab } from '../../../../../components/features/background/AppQueuesTab.js';

// play-vivo Phase 5 (CAP-pv-app-queues) — the Queues sub-route of an app:
// the tab strip, then the Queues tab (AC-pv-34, AC-pv-35, AC-pv-36). "Limits"
// leads to the Schedules sub-route, where its drawer lives.

export default async function AppQueuesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [app, t, queues] = await Promise.all([
    prisma.app.findUnique({ where: { slug }, select: { slug: true, version: true, status: true } }),
    getTranslations('apps.detail'),
    queryCall<AppQueue[]>('appQueues.list', { slug }),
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
        active="queues"
        counts={queues.ok ? { queues: queues.data.length } : undefined}
      >
        <AppQueuesTab
          slug={app.slug}
          appName={app.slug}
          initialQueues={queues.ok ? queues.data : undefined}
          initialError={queues.ok ? undefined : queues.errorMessage}
        />
      </AppBackgroundSection>
    </div>
  );
}
