import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../../lib/db.js';
import { mutationCall, queryCall, type InternalApiResult } from '../../../../../lib/internal-api.js';
import { getSession } from '../../../../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../../../../lib/session-store.js';
import type { AppSchedule } from '../../../../../lib/background-actions.js';
import { DEFAULT_TIMEZONE } from '../../../../../lib/background-format.js';
import {
  AppBackgroundSection,
  LIMITS_QUERY,
  type AppLimits,
  type AppLimitsView,
} from '../../../../../components/features/background/AppLimitsDrawer.js';
import { AppSchedulesTab } from '../../../../../components/features/background/AppSchedulesTab.js';

// play-vivo Phase 3 (CAP-pv-app-schedules, CAP-pv-app-limits) — the Schedules
// sub-route of an app: the tab strip with "Limits", then the Schedules tab
// (AC-pv-29, AC-pv-30, AC-pv-32). The Limits drawer opens here (AC-pv-40);
// the detail and the Runs sub-route send "Limits" to `?limits=open`.

/** Same owner gate as lib/background-actions.ts: no session, no core call. */
async function requireOwner(): Promise<string> {
  const session = await getSession();
  const active = session.sessionId
    ? await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date())
    : null;
  if (!active) redirect('/login');
  return active.ownerUserId;
}

async function getAppLimits(slug: string): Promise<InternalApiResult<AppLimitsView>> {
  'use server';
  await requireOwner();
  return queryCall<AppLimitsView>('appSchedules.limits.get', { slug });
}

async function setAppLimits(slug: string, limits: AppLimits): Promise<InternalApiResult<AppLimitsView>> {
  'use server';
  const actorUserId = await requireOwner();
  const result = await mutationCall<{ ok: true; limits: AppLimitsView }>('appSchedules.limits.set', {
    slug,
    maxSchedules: limits.maxSchedules,
    minIntervalMinutes: limits.minIntervalMinutes,
    maxConcurrentRuns: limits.maxConcurrentRuns,
    actorUserId,
  });
  return result.ok ? { ...result, data: result.data.limits } : result;
}

export default async function AppSchedulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [app, t, schedules] = await Promise.all([
    prisma.app.findUnique({
      where: { slug },
      select: { slug: true, version: true, status: true, manifestSchemaVersion: true },
    }),
    getTranslations('apps.detail'),
    queryCall<AppSchedule[]>('appSchedules.list', { slug }),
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
        active="schedules"
        counts={schedules.ok ? { schedules: schedules.data.length } : undefined}
        limitsActions={{ getAppLimits, setAppLimits }}
        limitsOpen={query[LIMITS_QUERY] === 'open'}
      >
        <AppSchedulesTab
          slug={app.slug}
          appName={app.slug}
          manifestVersion={app.manifestSchemaVersion}
          initialSchedules={schedules.ok ? schedules.data : undefined}
          initialError={schedules.ok ? undefined : schedules.errorMessage}
          timeZone={DEFAULT_TIMEZONE}
        />
      </AppBackgroundSection>
    </div>
  );
}
