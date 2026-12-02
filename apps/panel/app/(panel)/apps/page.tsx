import Link from 'next/link';
import { GitBranch, Plus, Store } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import { AppLauncherTile } from '../../../components/features/AppLauncherTile.js';
import { AppsAutoRefresh } from '../../../components/features/AppsAutoRefresh.js';
import { PUBLISH_CHANNELS } from '../../../lib/nav-items.js';
import { resolveChannelConfig } from '../../../lib/channel-config.js';
import { uninstallNotice, type UninstallNoticeParams } from '../../../lib/uninstall-notice.js';
import { appOriginKey } from '../../../lib/app-channel-cards.js';

// Refoundation Phase 1 (AC-refound-01) — o dashboard apresenta exatamente
// duas entradas de publicação: "Instalar do Catálogo" (build publicado no
// aioson.com) e "Conectar Repositório" (deploy Git dos apps próprios). Os
// canais são mutuamente exclusivos (RULE-refound-03) e o painel não embute
// IDE/terminal (RULE-refound-04). No estado vazio as duas entradas são os
// CTAs primários; com apps instalados o grid segue sendo o widget focal
// (rule management-home-widgets).
//
// play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06): com o
// canal Repositório desligado em `PLAY_CHANNELS` (RULE-cloud-04), o header e
// o estado vazio mostram só "Instalar do Catálogo"; com a config default nada
// muda (AC-refound-01 intacto).

export default async function AppsPage({ searchParams }: { searchParams?: Promise<UninstallNoticeParams> }) {
  const t = await getTranslations('apps');
  const notice = uninstallNotice((await searchParams) ?? {});
  const channelConfig = resolveChannelConfig(process.env);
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
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{t('title')}</h1>
            <p className="mt-0.5 text-sm text-muted">{t('countLabel', { count: apps.length })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={PUBLISH_CHANNELS.catalog}
              className="flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
            >
              <Store className="h-4 w-4" aria-hidden="true" />
              {t('channels.catalog.cta')}
            </Link>
            {channelConfig.repositoryEnabled && (
              <Link
                href={PUBLISH_CHANNELS.repository}
                className="flex items-center gap-1.5 rounded-sm border border-border px-4 py-2 text-sm font-semibold text-fg transition-colors hover:border-primary-ink hover:text-primary-ink"
              >
                <GitBranch className="h-4 w-4" aria-hidden="true" />
                {t('channels.repository.cta')}
              </Link>
            )}
          </div>
        </header>

        {notice && (
          <p className="break-words rounded-sm border border-border bg-card px-4 py-3 text-sm" role="status" data-uninstall-notice>
            {'removedCopy' in notice ? <>{t('uninstallBackupNotice', { slug: notice.slug })} <Link className="underline" href="/workbench/removed">{t('uninstall.dockerBackupLocation')}</Link></> : t('uninstallNotice', { slug: notice.slug, files: notice.files.join(', ') })}
          </p>
        )}

        {apps.length === 0 ? (
          <ChannelPicker repositoryEnabled={channelConfig.repositoryEnabled} />
        ) : (
          <AppsGrid
            apps={apps.map((app) => ({
              slug: app.slug,
              version: app.version,
              status: app.status,
              port: app.ports[0]?.port ?? null,
              domain: app.domains[0]?.hostname ?? null,
              installSource: app.installSource,
            }))}
          />
        )}
      </div>
    </>
  );
}

/**
 * Estado vazio: as entradas de publicação da instalação como CTAs primários —
 * as duas na config default, só o Catálogo com o Repositório desligado
 * (AC-cloud-06).
 */
async function ChannelPicker({ repositoryEnabled }: { repositoryEnabled: boolean }) {
  const t = await getTranslations('apps.channels');
  return (
    <div className={repositoryEnabled ? 'grid gap-4 sm:grid-cols-2' : 'grid max-w-xl gap-4'}>
      <ChannelCard
        href={PUBLISH_CHANNELS.catalog}
        icon={<Store className="h-6 w-6" aria-hidden="true" />}
        title={t('catalog.title')}
        body={t('catalog.body')}
        cta={t('catalog.cta')}
        primary
      />
      {repositoryEnabled && (
        <ChannelCard
          href={PUBLISH_CHANNELS.repository}
          icon={<GitBranch className="h-6 w-6" aria-hidden="true" />}
          title={t('repository.title')}
          body={t('repository.body')}
          cta={t('repository.cta')}
        />
      )}
    </div>
  );
}

type AppTile = Pick<
  React.ComponentProps<typeof AppLauncherTile>,
  'slug' | 'version' | 'status' | 'port' | 'domain'
> & { installSource: string };

async function AppsGrid({ apps }: { apps: AppTile[] }) {
  const t = await getTranslations('apps.channels');
  const tOrigin = await getTranslations('apps.origin');
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {apps.map((app) => (
        <AppLauncherTile
          key={app.slug}
          slug={app.slug}
          version={app.version}
          status={app.status}
          port={app.port}
          domain={app.domain}
          origin={appOriginKey(app.installSource)}
          originLabel={tOrigin(appOriginKey(app.installSource))}
        />
      ))}

      <Link
        href={PUBLISH_CHANNELS.catalog}
        className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-hover bg-transparent p-5 text-muted transition-colors hover:border-primary-ink hover:bg-card hover:text-primary-ink"
      >
        <Plus className="h-8 w-8" aria-hidden="true" />
        <span className="mt-2 text-xs font-medium">{t('catalog.cta')}</span>
      </Link>
    </div>
  );
}

function ChannelCard({
  href,
  icon,
  title,
  body,
  cta,
  primary = false,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  body: string;
  cta: string;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col rounded-md border border-border bg-card p-6 transition-colors hover:border-primary-ink"
    >
      <span
        className={`flex h-11 w-11 items-center justify-center rounded-lg ${
          primary ? 'bg-primary/10 text-primary-ink' : 'bg-muted/10 text-secondary'
        }`}
      >
        {icon}
      </span>
      <h2 className="mt-4 text-base font-semibold">{title}</h2>
      <p className="mt-1.5 flex-1 text-sm text-muted">{body}</p>
      <span
        className={`mt-4 inline-flex w-fit items-center rounded-sm px-4 py-2 text-sm font-semibold ${
          primary
            ? 'bg-primary text-primary-fg'
            : 'border border-border text-fg'
        }`}
      >
        {cta}
      </span>
    </Link>
  );
}
