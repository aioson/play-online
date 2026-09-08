import { Terminal, KeyRound, Server, Clock, GitBranch, Building2, Users, Crown, Shield, Globe } from 'lucide-react';
import { updatePortalConfigAction } from '../../../lib/portal-actions.js';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '../../../components/ui/card.js';
import { TwoFactorCard } from '../../../components/features/TwoFactorCard.js';
import { AppearanceCard } from '../../../components/features/AppearanceCard.js';
import { getAppearance } from '../../../lib/theme.js';
import { resolveChannelConfig } from '../../../lib/channel-config.js';

// Phase 3 (panel-ui-core, slice 35) — Settings.
// Architect Phase 3 round 2: Settings started **read-only in v1** (operator
// edits happen via CLI / install.sh / direct VPS). The page exists so the
// sidebar link goes somewhere meaningful and the owner has a single place
// to see installation identity + counts.
//
// Refoundation Phase 3 (CAP-refound-panel-security, F5) promoted 2FA out of
// out-of-scope: the Security card below enrolls/disables TOTP. Still out of
// scope: CAPTCHA and IP allowlist (F5), editing the Installation row and
// password recovery UI — each keeps its CLI hint instead.
//
// painel-peles (CAP-pp-appearance-surface): Aparência abre a pilha. É a única
// superfície do painel onde a escolha é do operador e não do estado do
// servidor, e é onde as oito peles deixam de ser inalcançáveis.

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [installation, appCount, domainCount, auditCount, sshKey, portalConfig, appearance, t] = await Promise.all([
    prisma.installation.findFirst(),
    prisma.app.count(),
    prisma.appDomain.count({ where: { removedAt: null } }),
    prisma.installAuditLog.count(),
    prisma.sshKeyPair.findFirst(),
    prisma.portalConfig.findFirst().catch(() => null),
    getAppearance(),
    getTranslations('settings'),
  ]);

  const installRoot = process.env.AIOSON_PLAY_ONLINE_ROOT ?? '/opt/aioson/play-online';
  const caddyAdminUrl = process.env.CADDY_ADMIN_URL ?? '';
  const caddyStateDir = process.env.CADDY_STATE_DIR ?? '';

  // play-online-cloud Phase 2 (AC-cloud-06, AC-cloud-07) — o que ESTA
  // instalação expõe, lido do `.env` gravado pelo instalador. Read-only de
  // propósito (RULE-cloud-04): nenhuma ação do painel religa canal ou muda a
  // borda — só quem opera o VPS.
  const channelConfig = resolveChannelConfig(process.env);
  const edgeTarget = process.env.PLAY_EDGE_TARGET?.trim() || null;
  const releaseVersion = process.env.PLAY_RELEASE_VERSION?.trim() || null;
  const channelLabels = channelConfig.channels
    .map((channel) =>
      channel === 'catalog'
        ? t('installation.channelCatalog')
        : t('installation.channelRepository'),
    )
    .join(' + ');

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </header>

      <AppearanceCard
        skin={appearance.skin}
        theme={appearance.theme}
        themeChosen={appearance.themeChosen}
      />

      <TwoFactorCard
        enabled={installation?.totpEnabledAt != null}
        enabledAt={installation?.totpEnabledAt?.toISOString().slice(0, 10) ?? null}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4" aria-hidden="true" />
            {t('installation.title')}
          </CardTitle>
          <CardDescription>{t('installation.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {installation ? (
            <>
              <Row label={t('installation.aiosonPlayId')} value={installation.aiosonPlayId} mono />
              <Row label={t('installation.ownerEmail')} value={installation.ownerEmail} />
              <Row label={t('installation.ownerUserId')} value={installation.ownerUserId} mono />
              <Row label={t('installation.vpsHostname')} value={installation.vpsHostname} mono />
              <Row label={t('installation.version')} value={installation.version} mono />
              <Row
                label={t('installation.installedAt')}
                value={installation.installedAt.toISOString().slice(0, 19).replace('T', ' ')}
              />
            </>
          ) : (
            <p className="text-muted">{t('installation.empty')}</p>
          )}
          <Row label={t('installation.channelsLabel')} value={channelLabels} />
          <Row
            label={t('installation.edgeTargetLabel')}
            value={edgeTarget ?? t('installation.edgeTargetDirect')}
            mono={edgeTarget != null}
          />
          <Row
            label={t('installation.releaseVersionLabel')}
            value={releaseVersion ?? t('installation.releaseVersionUnknown')}
            mono={releaseVersion != null}
          />
        </CardContent>
      </Card>

      <WorkspaceCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {t('counts.title')}
          </CardTitle>
          <CardDescription>{t('counts.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={t('counts.appsInstalled')} value={appCount} />
            <Stat label={t('counts.activeDomains')} value={domainCount} />
            <Stat label={t('counts.auditEntries')} value={auditCount} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="h-4 w-4" aria-hidden="true" />
            Portal Dashboard
          </CardTitle>
          <CardDescription>
            Configuração do portal público ({process.env.PLAY_ONLINE_DOMAIN ? `https://${process.env.PLAY_ONLINE_DOMAIN}` : 'localhost:3100'}). Nome e cor da empresa que aparecem no dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updatePortalConfigAction} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="companyName" className="text-xs text-muted">Nome da empresa</label>
              <input
                id="companyName"
                name="companyName"
                type="text"
                defaultValue={portalConfig?.companyName ?? ''}
                placeholder="Nome da empresa"
                className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm focus:border-primary-ink focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="primaryColor" className="text-xs text-muted">Cor primária</label>
              <div className="flex items-center gap-2">
                <input
                  id="primaryColor"
                  name="primaryColor"
                  type="color"
                  defaultValue={portalConfig?.primaryColor ?? '#22c55e'}
                  className="h-9 w-12 cursor-pointer rounded-sm border border-border"
                />
                <span className="font-mono text-xs text-muted">{portalConfig?.primaryColor ?? '#22c55e'}</span>
              </div>
            </div>
            <button
              type="submit"
              className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
            >
              Salvar
            </button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4" aria-hidden="true" />
            {t('runtime.title')}
          </CardTitle>
          <CardDescription>{t('runtime.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Row label={t('runtime.installRoot')} value={installRoot} mono />
          <Row
            label={t('runtime.caddyAdmin')}
            value={caddyAdminUrl || t('runtime.caddyAdminMissing')}
            mono
          />
          <Row
            label={t('runtime.caddyStateDir')}
            value={caddyStateDir || t('runtime.caddyStateDirMissing')}
            mono
          />
          <Row label={t('runtime.auditRetention')} value={t('runtime.auditRetentionValue')} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            SSH Deploy Key
          </CardTitle>
          <CardDescription>
            Adicione esta chave pública como Deploy Key no seu repositório GitHub para habilitar o deploy via git.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {sshKey ? (
            <>
              <div className="overflow-x-auto rounded-sm border border-border bg-subtle p-3 font-mono text-xs leading-relaxed break-all">
                {sshKey.publicKey}
              </div>
              <Row label="Fingerprint" value={sshKey.fingerprint} mono />
              <Row label="Criado em" value={sshKey.createdAt.toISOString().slice(0, 19).replace('T', ' ')} />
            </>
          ) : (
            <p className="text-muted">
              Nenhuma chave SSH gerada ainda. A chave será criada automaticamente no primeiro deploy via GitHub,
              ou via CLI: <code className="rounded-sm bg-subtle px-1.5 py-0.5 font-mono text-xs">play-online ssh-key show</code>
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {t('sensitive.title')}
          </CardTitle>
          <CardDescription>{t('sensitive.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <CliHint
            label={t('sensitive.rotateSecret')}
            command="play-online rotate-secret --yes"
            note={t('sensitive.rotateSecretNote')}
          />
          <CliHint
            label={t('sensitive.certRefresh')}
            command="play-online cert-refresh"
            note={t('sensitive.certRefreshNote')}
          />
          <CliHint
            label={t('sensitive.resurrect')}
            command="play-online resurrect"
            note={t('sensitive.resurrectNote')}
          />
          <CliHint
            label={t('sensitive.uninstall')}
            command="sudo /opt/aioson/play-online-src/scripts/uninstall.sh --yes"
            note={t('sensitive.uninstallNote')}
          />
        </CardContent>
      </Card>
    </div>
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
      <span className={mono ? 'truncate font-mono text-xs' : 'truncate'}>{value}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-muted/5 p-3">
      <div className="text-2xl font-semibold">{value.toLocaleString()}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </div>
  );
}

function CliHint({
  label,
  command,
  note,
}: {
  label: string;
  command: string;
  note: string;
}) {
  return (
    <div className="space-y-1 rounded border border-border bg-muted/5 p-3">
      <div className="text-sm font-medium">{label}</div>
      <code className="block overflow-x-auto rounded bg-muted/10 px-2 py-1 font-mono text-xs">
        {command}
      </code>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

const ROLE_ICONS: Record<string, typeof Crown> = {
  OWNER: Crown,
  ADMIN: Shield,
};

function WorkspaceCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4" aria-hidden="true" />
          Workspace
        </CardTitle>
        <CardDescription>
          Workspace do aioson.com vinculado a esta instalação. Membros com role ADMIN podem acessar o painel.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <WorkspaceMembers />
      </CardContent>
    </Card>
  );
}

async function WorkspaceMembers() {
  // Fetch workspace data server-side
  const { getSession } = await import('../../../lib/session.js');
  const { PrismaOwnerSessionStore } = await import('../../../lib/session-store.js');
  const { decryptBearer } = await import('../../../lib/crypto.js');
  const { fetchWorkspaces } = await import('../../../lib/aioson-com-client.js');

  const session = await getSession();
  if (!session.sessionId) {
    return <p className="text-muted">Sessão não encontrada.</p>;
  }

  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) {
    return <p className="text-muted">Sessão expirada.</p>;
  }

  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return <p className="text-muted">Configuração incompleta.</p>;
  }

  let workspaces: Array<{ id: string; name: string; slug: string }> = [];
  try {
    const bearer = decryptBearer(
      { ciphertext: active.bearerEncrypted, iv: active.bearerIv, authTag: active.bearerAuthTag },
      secret,
    );
    const baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com';
    workspaces = await fetchWorkspaces(bearer, baseUrl);
  } catch {
    return (
      <p className="text-muted">
        Não foi possível carregar workspaces do aioson.com.
      </p>
    );
  }

  if (workspaces.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-muted">Nenhum workspace vinculado.</p>
        <a
          href="https://aioson.com/dashboard/workspaces"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm text-primary-ink hover:underline"
        >
          Criar workspace no aioson.com
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {workspaces.map((ws) => (
        <div key={ws.id} className="flex items-center gap-3 rounded-sm border border-border p-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-sm font-bold text-primary-ink">
            {ws.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="font-medium">{ws.name}</div>
            <div className="flex items-center gap-1 text-xs text-muted">
              <Users className="h-3 w-3" />
              {ws.slug}
            </div>
          </div>
        </div>
      ))}
      <p className="text-xs text-muted">
        Gerencie membros e convites em{' '}
        <a href="https://aioson.com/dashboard/workspaces" target="_blank" rel="noopener noreferrer" className="text-primary-ink hover:underline">
          aioson.com/dashboard/workspaces
        </a>
      </p>
    </div>
  );
}
