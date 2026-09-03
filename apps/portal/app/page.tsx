import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../lib/db.js';
import { ExternalLink, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

const STATUS_DOT: Record<string, string> = {
  running: 'bg-app-running',
  stopped: 'bg-app-idle',
  error: 'bg-danger',
};

export default async function LandingPage() {
  const t = await getTranslations('landing');
  const domain = process.env.PLAY_ONLINE_DOMAIN || undefined;

  const [apps, portalConfig] = await Promise.all([
    prisma.app.findMany({
      where: { status: { in: ['running', 'stopped'] } },
      orderBy: [{ displayOrder: 'asc' }, { updatedAt: 'desc' }],
      include: {
        ports: { where: { processName: 'default' }, take: 1 },
      },
    }),
    prisma.portalConfig.findFirst().catch(() => null),
  ]);

  const companyName = portalConfig?.companyName || 'AIOSON';

  return (
    <div className="flex min-h-screen flex-col" style={{
      // CAP-pp-portal-skin: a lavagem de ambiente sai dos slots da pele, e não
        // do verde e do ciano do sistema aposentado, que continuavam pintando
        // por cima da paleta nova.
        background:
          'linear-gradient(115deg, rgb(var(--marca) / 0.07), transparent 32%), linear-gradient(245deg, rgb(var(--produto) / 0.055), transparent 36%)',
    }}>
      {/* Hero */}
      <header className="flex flex-1 flex-col items-center justify-center px-6 py-20">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-primary text-3xl font-bold text-primary-fg shadow-lg">
          {companyName.charAt(0)}
        </div>
        <h1 className="mt-5 text-3xl font-bold">{companyName}</h1>
        <p className="mt-2 max-w-md text-center text-sm text-secondary">
          {t('description')}
        </p>

        <Link
          href="/dashboard"
          className="mt-8 flex items-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
        >
          {t('accessDashboard')}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </header>

      {/* App list */}
      {apps.length > 0 && (
        <section className="border-t border-border bg-card px-6 py-10">
          <h2 className="mb-6 text-center text-sm font-semibold text-secondary">
            {t('installedApps')}
          </h2>
          <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2 md:grid-cols-3">
            {apps.map((app) => {
              const port = app.ports[0]?.port;
              const url = domain
                ? `https://${app.slug}.${domain}`
                : port
                  ? `http://localhost:${port}`
                  : null;

              return (
                <div
                  key={app.slug}
                  className="flex items-center gap-3 rounded-lg border border-border bg-bg p-3 transition-colors hover:bg-card-hover"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-bold text-primary">
                    {app.slug.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{app.slug}</p>
                    <div className="flex items-center gap-1">
                      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[app.status] ?? 'bg-muted'}`} />
                      <span className="text-[10px] text-muted">
                        {app.status === 'running' ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  </div>
                  {url && app.status === 'running' && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-sm p-1 text-muted hover:text-fg"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
