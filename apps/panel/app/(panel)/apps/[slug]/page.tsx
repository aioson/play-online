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
import { AppRedisCard } from '../../../../components/features/AppRedisCard.js';
import { DeployChannelCard } from '../../../../components/features/DeployChannelCard.js';
import { AuthBindingCard } from '../../../../components/features/AuthBindingCard.js';
import { AiPlatformCard } from '../../../../components/features/AiPlatformCard.js';
import { AppOriginBadge } from '../../../../components/features/AppOriginBadge.js';
import { PlayOriginNotice } from '../../../../components/features/PlayOriginNotice.js';
import { getAiPlatformStatus } from '../../../../lib/ai-platform-actions.js';
import type { AuthBindingStatus } from '../../../../lib/install-actions.js';
// From `lib/`, never from the card: the card is a `'use client'` module, and
// calling one of its exports during this server render throws at runtime
// (`Attempted to call resolveAppChannelCards() from the server`).
import {
  appOriginKey,
  resolveAppChannelCards,
  type AppInstallSource,
} from '../../../../lib/app-channel-cards.js';
import {
  triggerDeploy,
  getDeployChannelStatusAction,
  listPendingDeploymentsAction,
} from '../../../../lib/deploy-actions.js';
import {
  deriveDeployChannelAccess,
  resolveCurrentWorkspaceRole,
} from '../../../../lib/workspace-role.js';
import { fetchMarketplaceCatalog } from '../../../../lib/aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from '../../../../lib/owner-bearer.js';
import {
  resolveUpdateAvailability,
  type PublishedVersionLookup,
  type UpdateAvailability,
} from '../../../../lib/update-availability.js';
import { getAppDatabaseStatusAction } from '../../../../lib/database-actions.js';
import { getAppRedisStatusAction } from '../../../../lib/app-redis-actions.js';
import { AppBackgroundSection } from '../../../../components/features/background/AppLimitsDrawer.js';
import { AppSchedulesTab } from '../../../../components/features/background/AppSchedulesTab.js';
import { DEFAULT_TIMEZONE } from '../../../../lib/background-format.js';
import { queryCall } from '../../../../lib/internal-api.js';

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
  const tBackground = await getTranslations('background.tabs');
  const tOrigin = await getTranslations('apps.origin');

  if (!app) notFound();

  const backupRoot = app.installSource === 'play' ? await queryCall<string | null>('apps.uninstallBackupRoot', { slug }) : null;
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
  // AC-pdc-16 / RULE-pdc-10: Deploy and Atualizar are opposite channels, so
  // both cards read the same single source instead of two conditions that can
  // drift apart.
  const channelCards = resolveAppChannelCards(app.installSource as AppInstallSource);

  let updateAvailability: UpdateAvailability | null = null;
  if (channelCards.showUpdate) {
    const owner = await resolveOwnerBearer();
    const catalog = owner.ok
      ? await fetchMarketplaceCatalog(owner.bearer, aiosonComBaseUrl())
      : null;
    // AC-cloud-02: o direito vem da linha do Catálogo desta consulta — nunca
    // do `catalog_pricing` gravado no install, que BR-cloud-05 torna obsoleto
    // a qualquer cancelamento. `expired`/`missing` num app PAID tiram a
    // oferta do card ("assinatura vencida", sem Atualizar nem Reinstalar).
    const catalogEntry =
      catalog?.ok === true
        ? catalog.apps.find((entry) => entry.slug === app.slug)
        : undefined;
    const lookup: PublishedVersionLookup =
      catalog?.ok === true
        ? { consulted: true, version: catalogEntry?.version ?? null }
        : { consulted: false };
    updateAvailability = resolveUpdateAvailability(app.version, lookup, catalogEntry?.entitlement);
  }

  // banco-do-app (AC-bda-09) — o banco do app, de qualquer origem: o que o
  // Play criou no próprio servidor, um container de antes desta feature ou uma
  // conexão que o Play não criou. A API interna fora do ar não pode derrubar o
  // detalhe do app: o card diz que não conseguiu ler.
  // bancos-gerenciados (AC-bgr-44): o Redis do app, com a mesma regra — a API
  // fora do ar vira "não foi possível ler", nunca um detalhe que não abre.
  const [database, aiPlatform, redis] = await Promise.all([
    getAppDatabaseStatusAction(app.slug),
    // gateway-ia-central (AC-gic-23): o estado da IA da plataforma. O core e o
    // gateway têm prazo; uma falha vira "Indisponível", nunca um detalhe que
    // não abre.
    getAiPlatformStatus(app.slug),
    getAppRedisStatusAction(app.slug),
  ]);
  const databaseStatus = database.ok ? database.status : null;
  const redisStatus = redis.ok ? redis.status : null;

  // Canal Projetos (CAP-pdc-project-surface). O papel decide se a superfície
  // existe (AC-pdc-11) e quem publica (RULE-pdc-06); ele é resolvido no
  // servidor porque uma resposta no cliente seria sugestão, não portão.
  // Nem a API interna nem o aioson.com fora do ar podem derrubar o detalhe.
  const deployChannel = channelCards.showDeploy
    ? await (async () => {
        const [role, status, pending] = await Promise.all([
          resolveCurrentWorkspaceRole(),
          getDeployChannelStatusAction(app.slug),
          listPendingDeploymentsAction(app.slug),
        ]);
        if (!status.ok) return null;
        return {
          access: deriveDeployChannelAccess(role),
          // RULE-pdc-08: the gate names the destination, so it reads the same
          // hostname the operator sees on the Domains card. Without a bound
          // domain the slug is the honest answer — inventing a URL here would
          // put a promise in an irreversible confirmation.
          host: app.domains[0]?.hostname ?? app.slug,
          // The backup confirmation names the database when there is one to
          // name; with none, the gate keeps its generic wording.
          databaseName: databaseStatus && databaseStatus.kind !== 'none' ? (databaseStatus.name ?? null) : null,
          status: {
            enabled: status.enabled,
            enabledAt: status.enabledAt,
            lastPublishedAt: status.lastPublishedAt,
            lastPublishedBy: status.lastPublishedBy,
            lastPublishedCommit: status.lastPublishedCommit,
          },
          // A pendência ilegível não some: o canal mostra o estado que
          // conseguiu ler, e uma lista vazia é lida como "nada esperando"
          // (AC-pdc-12), nunca como falha silenciosa da leitura.
          deliveries: pending.ok ? pending.deliveries : [],
        };
      })()
    : null;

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
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold">
              {app.slug}
              <AppOriginBadge origin={appOriginKey(app.installSource)} label={tOrigin(appOriginKey(app.installSource))} />
            </h1>
            <p className="text-sm text-muted">
              {t('statusLine', { version: app.version, status: app.status })}
            </p>
          </div>
          <code className="rounded bg-muted/10 px-2 py-1 font-mono text-xs">
            {t('idLabel', { id: app.id.toString() })}
          </code>
        </header>

        {/* play-desktop-vps-bridge (AC-pdvb-34): the versions of an app "Do
            Play" come from the Play desktop; variables, domain and limits
            stay editable below. */}
        {app.installSource === 'play' && (
          <PlayOriginNotice
            title={t('playNotice.title')}
            body={t('playNotice.body')}
            projectLabel={app.projectLabel}
            projectLabelCaption={t('playNotice.projectLabel')}
          />
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('actions')}</CardTitle>
          </CardHeader>
          <CardContent>
            <AppActionsMenu slug={app.slug} status={app.status} />
          </CardContent>
        </Card>

        {/* play-vivo (CAP-pv-app-schedules, CAP-pv-app-limits): the app's
            background work — tabs with "Limits", the Schedules tab first. */}
        <section aria-label={tBackground('section')} className="space-y-3">
          <h2 className="text-base font-semibold">{tBackground('section')}</h2>
          <AppBackgroundSection slug={app.slug} appName={app.slug} active="schedules">
            <AppSchedulesTab
              slug={app.slug}
              appName={app.slug}
              manifestVersion={app.manifestSchemaVersion}
              timeZone={DEFAULT_TIMEZONE}
            />
          </AppBackgroundSection>
        </section>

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

        {/* AC-pdc-05 / AC-pdc-16: o card Deploy ocupa a mesma posição que o
            card Atualizar ocupa para o Catálogo — a simetria é o que faz o
            operador reconhecer os dois canais como o mesmo gesto. */}
        {deployChannel && (
          <DeployChannelCard
            appSlug={app.slug}
            installSource={app.installSource as AppInstallSource}
            status={deployChannel.status}
            deliveries={deployChannel.deliveries}
            access={deployChannel.access}
            host={deployChannel.host}
            databaseName={deployChannel.databaseName}
          />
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
            // QA-PDC-07: once the channel is on, publishing belongs to the gate.
            // This card's own button reaches `deploy.trigger` directly, which
            // runs the migration with no backup confirmation and no role check,
            // and leaves the pendency behind — the gate the channel built would
            // be one click away from irrelevant.
            channelOwnsPublication={deployChannel?.status.enabled === true}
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

        <ManagedDatabaseCard appSlug={app.slug} status={databaseStatus} />

        <AppRedisCard status={redisStatus} />

        {/* auth-servico-embarcado (AC-ase-10, AC-ase-13): the binding state the
            install persisted — active, failed with its cause, origin pending —
            and "recriar vínculo". An embedded app shows the card in its
            embedded state, without recreate: there is no binding to recreate
            (RULE-ase-06). */}
        <AuthBindingCard
          slug={app.slug}
          bindingId={app.authBindingId}
          status={(app.authBindingStatus as AuthBindingStatus | null) ?? null}
        />

        {/* gateway-ia-central (AC-gic-23, AC-gic-29): some quando o operador
            não serve o app ou este Play não tem IA da plataforma. */}
        {aiPlatform.state !== 'hidden' && <AiPlatformCard slug={app.slug} initial={aiPlatform} />}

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
            <UninstallConfirm slug={app.slug} database={databaseStatus} redis={redisStatus} backupRoot={backupRoot?.ok ? backupRoot.data : null} />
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
