import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../lib/db.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../../../components/ui/card.js';
import { AppActionsMenu } from '../../../../components/features/AppActionsMenu.js';
import { UninstallConfirm } from '../../../../components/features/UninstallConfirm.js';
import { AppsAutoRefresh } from '../../../../components/features/AppsAutoRefresh.js';
import { DeploySection } from '../../../../components/features/DeploySection.js';
import { UpdateAppButton } from '../../../../components/features/UpdateAppButton.js';
import { ManagedDatabaseCard } from '../../../../components/features/ManagedDatabaseCard.js';
import { triggerDeploy } from '../../../../lib/deploy-actions.js';
import { fetchMarketplaceCatalog } from '../../../../lib/aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from '../../../../lib/owner-bearer.js';
import {
  resolveUpdateAvailability,
  type PublishedVersionLookup,
  type UpdateAvailability,
} from '../../../../lib/update-availability.js';
import { listDatabasesForAppAction } from '../../../../lib/database-actions.js';

// Phase 3 (panel-ui-core, slice 32) — App detail page.
// AC-PUC-07: per-app actions visible (start/stop/restart/logs/env/uninstall).
// 404 page when slug doesn't exist.

export default async function AppDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [app, t] = await Promise.all([
    prisma.app.findUnique({
      where: { slug },
      include: {
        ports: { orderBy: { boundAt: 'asc' } },
        runtime: true,
        domains: {
          where: { removedAt: null },
          orderBy: { boundAt: 'desc' },
        },
      },
    }),
    getTranslations('apps.detail'),
  ]);

  if (!app) notFound();

  const deployHistory = app.installSource === 'github'
    ? await prisma.deployLog.findMany({
        where: { appId: app.id },
        orderBy: { startedAt: 'desc' },
        take: 5,
      })
    : [];

  // Canal Catálogo (AC-refound-02): a versão-alvo do "Atualizar" vem do build
  // publicado, consultado sob a identidade do dono (RULE-refound-07).
  // AC-refound-09 / BR-refound-11: "não consegui consultar" e "consultei e este
  // app não está no Catálogo" são causas distintas — as duas impedem a oferta,
  // mas dizem coisas diferentes. Catálogo fora do ar não quebra o detalhe.
  let updateAvailability: UpdateAvailability | null = null;
  if (app.installSource === 'marketplace') {
    const owner = await resolveOwnerBearer();
    const catalog = owner.ok
      ? await fetchMarketplaceCatalog(owner.bearer, aiosonComBaseUrl())
      : null;
    const lookup: PublishedVersionLookup =
      catalog?.ok === true
        ? {
            consulted: true,
            version: catalog.apps.find((entry) => entry.slug === app.slug)?.version ?? null,
          }
        : { consulted: false };
    updateAvailability = resolveUpdateAvailability(app.version, lookup);
  }

  // Banco gerenciado (AC-refound-06) — serve apps dos dois canais. A API
  // interna fora do ar não pode derrubar o detalhe do app.
  const databases = await listDatabasesForAppAction(app.slug);
  const managedDatabases = databases.ok ? (databases.databases ?? []) : [];

  const fmt = (d: Date | null) =>
    d ? d.toISOString().slice(0, 19).replace('T', ' ') : t('runtime.none');

  return (
    <>
      <AppsAutoRefresh />
      <div className="space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <Link href="/apps" className="inline-flex items-center text-sm text-muted hover:text-fg">
              <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              {t('backToApps')}
            </Link>
            <h1 className="mt-1 text-2xl font-semibold">{app.slug}</h1>
            <p className="text-sm text-muted">
              {t('statusLine', { version: app.version, status: app.status })}
            </p>
          </div>
          <code className="rounded bg-muted/10 px-2 py-1 font-mono text-xs">
            {t('idLabel', { id: app.id.toString() })}
          </code>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('actions')}</CardTitle>
          </CardHeader>
          <CardContent>
            <AppActionsMenu slug={app.slug} status={app.status} />
          </CardContent>
        </Card>

        {updateAvailability && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('update.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <UpdateAppButton slug={app.slug} availability={updateAvailability} />
            </CardContent>
          </Card>
        )}

        {app.installSource === 'github' && app.gitRepoUrl && (
          <DeploySection
            slug={app.slug}
            gitRepoUrl={app.gitRepoUrl}
            gitBranch={app.gitBranch ?? 'main'}
            gitLastCommit={app.gitLastCommit}
            deployHistory={deployHistory.map((l) => ({
              id: l.id.toString(),
              commitHash: l.commitHash,
              commitMsg: l.commitMsg,
              trigger: l.trigger,
              status: l.status,
              startedAt: l.startedAt.toISOString(),
              finishedAt: l.finishedAt?.toISOString() ?? null,
              durationMs: l.durationMs,
              errorStep: l.errorStep,
            }))}
            deployAction={triggerDeploy}
          />
        )}

        <RuntimeCard
          installDir={app.installDir}
          installedAt={fmt(app.installedAt)}
          lastStartedAt={fmt(app.lastStartedAt)}
          pm2ProcessId={app.runtime?.pm2ProcessId ?? null}
          crashState={app.runtime?.crashState ?? null}
          restartCount={app.runtime?.restartCount60s ?? 0}
        />

        <ManagedDatabaseCard appSlug={app.slug} databases={managedDatabases} />

        <PortsCard ports={app.ports.map((p) => ({ processName: p.processName, port: p.port, kind: p.kind }))} />

        <DomainsCard
          domains={app.domains.map((d) => ({
            id: d.id.toString(),
            scheme: d.scheme,
            hostname: d.hostname,
            certStatus: d.certStatus,
            expiresOn: d.expiresAt ? d.expiresAt.toISOString().slice(0, 10) : null,
          }))}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base text-danger">{t('danger.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <UninstallConfirm slug={app.slug} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

async function RuntimeCard(props: {
  installDir: string;
  installedAt: string;
  lastStartedAt: string;
  pm2ProcessId: string | null;
  crashState: string | null;
  restartCount: number;
}) {
  const t = await getTranslations('apps.detail.runtime');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <Row label={t('installDir')} value={props.installDir} mono />
        <Row label={t('installedAt')} value={props.installedAt} />
        <Row label={t('lastStarted')} value={props.lastStartedAt} />
        <Row label={t('pm2Process')} value={props.pm2ProcessId ?? t('none')} mono />
        <Row label={t('crashState')} value={props.crashState ?? t('none')} />
        <Row label={t('restartCount')} value={String(props.restartCount)} />
      </CardContent>
    </Card>
  );
}

async function PortsCard({
  ports,
}: {
  ports: Array<{ processName: string; port: number; kind: string }>;
}) {
  const t = await getTranslations('apps.detail.ports');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {ports.length === 0 ? (
          <p className="text-sm text-muted">{t('empty')}</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {ports.map((p) => (
              <li key={`${p.processName}-${p.port}`} className="font-mono">
                {p.processName}: 127.0.0.1:{p.port} · {p.kind}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

async function DomainsCard({
  domains,
}: {
  domains: Array<{
    id: string;
    scheme: string;
    hostname: string;
    certStatus: string;
    expiresOn: string | null;
  }>;
}) {
  const t = await getTranslations('apps.detail.domains');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {domains.length === 0 ? (
          // AC-refound-04 / PROM-11: o caminho é o guia assistido, não a CLI.
          <div className="space-y-3">
            <p className="text-sm text-muted">{t('empty')}</p>
            <Link
              href="/domains/connect"
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
            >
              {t('connectCta')}
            </Link>
          </div>
        ) : (
          <ul className="space-y-1 text-sm">
            {domains.map((d) => (
              <li key={d.id} className="font-mono">
                {d.scheme}://{d.hostname}{' '}
                <span className="text-muted">
                  · {t('certPrefix')} {d.certStatus}
                </span>
                {d.expiresOn && (
                  <span className="text-muted"> · {t('expires', { date: d.expiresOn })}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    // Duas colunas com a primeira de largura fixa, e nao `justify-between`.
    // Empurrar o valor para a borda funciona em card estreito; num card de
    // ~1000px abria 700px de vazio entre rotulo e valor, e o olho tinha que
    // atravessar a tela para ler o par. A largura fixa tambem alinha os valores
    // entre linhas, que `justify-between` nao faz.
    <div className="grid grid-cols-[13rem_minmax(0,1fr)] items-baseline gap-x-6">
      <span className="text-muted">{label}</span>
      <span className={mono ? 'truncate font-mono text-xs' : 'truncate'}>
        {value}
      </span>
    </div>
  );
}
