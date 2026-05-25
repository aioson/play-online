import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../../lib/db.js';
import { queryCall } from '../../../../../lib/internal-api.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../../../../components/ui/card.js';
import {
  LiveLogPane,
  type LogsPayload,
} from '../../../../../components/features/LiveLogPane.js';

// Phase 3 (panel-ui-core, slice 33) — Logs view.
// AC-PUC-08: pm2-logrotate stdout/stderr tail, stream filter, auto-scroll,
// download. Initial payload is fetched server-side so the first render
// already shows content; LiveLogPane then refreshes every 5s.

export default async function AppLogsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [app, t, result] = await Promise.all([
    prisma.app.findUnique({
      where: { slug },
      select: { slug: true, status: true, version: true },
    }),
    getTranslations('apps.logs'),
    queryCall<LogsPayload>('apps.logs', { slug, stream: 'both' }),
  ]);
  if (!app) notFound();

  const initial: LogsPayload = result.ok
    ? result.data
    : { maxBytes: 0, chunks: [] };

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <Link
          href={`/apps/${slug}`}
          className="inline-flex items-center text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {slug}
        </Link>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">
          {t('subtitle', { version: app.version, status: app.status })}
        </p>
      </header>

      {!result.ok && (
        <Card>
          <CardContent>
            <p className="text-sm text-danger" role="alert">
              {result.errorMessage}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('tailTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <LiveLogPane slug={slug} initial={initial} />
        </CardContent>
      </Card>
    </div>
  );
}
