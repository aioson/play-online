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
import { PanelSessionsCard } from '../../../components/features/PanelSessionsCard.js';
import { listPanelSessionsForOwner } from '../../../lib/session-actions.js';
import { buildSessionDirectory } from '../../../lib/session-directory.js';
import { fetchLinkedWorkspace, type LinkedWorkspace } from '../../../lib/aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from '../../../lib/owner-bearer.js';
import { getAppearance } from '../../../lib/theme.js';
import { resolveChannelConfig } from '../../../lib/channel-config.js';
import { PlatformAddressesCard } from '../../../components/features/PlatformAddressesCard.js';
import { getPlatformAddressesAction } from '../../../lib/platform-address-actions.js';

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

  // licenca-por-workspace (QA-LPW-01) — a página é de quem entra no painel; o
  // card de sessões é do dono da instalação. `null` aqui é um card a menos,
  // não uma rota perdida: até esta correção a leitura redirecionava do corpo
  // da página e levava o co-administrador inteiro embora.
  const panelSessions = await listPanelSessionsForOwner();

  // play-desktop-vps-bridge (AC-pdvb-37): the Auth and portal addresses — only
  // on a VPS of the Docker engine, and only for the owner.
  const platformAddresses = await getPlatformAddressesAction();

  // Uma leitura só de `/members` para os dois cards abaixo: o de Workspace
  // mostra os membros, e o de sessões usa o mesmo mapa para dizer de quem é
  // cada sessão em vez de um id opaco (QA-LPW-02).
  const linkedWorkspace = installation?.projectId
    ? await loadLinkedWorkspace(installation.aiosonPlayId)
    : null;
  const sessionDirectory = buildSessionDirectory({
    owner: installation
      ? { userId: installation.ownerUserId, email: installation.ownerEmail }
      : null,
    members: linkedWorkspace?.members ?? [],
  });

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

      <PlatformAddressesCard state={platformAddresses} />

      <WorkspaceCard
        projectId={installation?.projectId ?? null}
        workspace={linkedWorkspace}
      />

      {panelSessions && (
        <PanelSessionsCard sessions={panelSessions} directory={sessionDirectory} />
      )}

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

// licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-10,
// AC-lpw-11) — o card do workspace **vinculado**.
//
// Antes desta feature ele listava os workspaces *da conta* que estava olhando a
// tela e chamava a lista vazia de "Nenhum workspace vinculado": mentia nos dois
// sentidos, porque uma conta com três workspaces via três linhas sem que
// nenhuma delas estivesse vinculada, e o vínculo de verdade nunca existia
// (`linkWorkspaceAction` não chamava o aioson.com). Agora a fonte é
// `installations.project_id` e a rota `/members`, que é quem sabe quem entra
// como co-administrador.

/**
 * A leitura do `/members`, feita uma vez pela página. Devolve `null` tanto
 * quando não há vínculo quanto quando o aioson.com não responde — quem chama
 * distingue os dois pelo `project_id` gravado aqui, que não depende da rede.
 */
async function loadLinkedWorkspace(aiosonPlayId: string): Promise<LinkedWorkspace | null> {
  const owner = await resolveOwnerBearer();
  if (!owner.ok) return null;
  return fetchLinkedWorkspace(owner.bearer, aiosonPlayId, aiosonComBaseUrl());
}

async function WorkspaceCard({
  projectId,
  workspace,
}: {
  projectId: string | null;
  workspace: LinkedWorkspace | null;
}) {
  const t = await getTranslations('settings.workspace');

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <LinkedWorkspace projectId={projectId} workspace={workspace} />
      </CardContent>
    </Card>
  );
}

async function LinkedWorkspace({
  projectId,
  workspace,
}: {
  projectId: string | null;
  workspace: LinkedWorkspace | null;
}) {
  const t = await getTranslations('settings.workspace');

  if (!projectId) {
    return (
      <div className="space-y-2">
        <p className="text-muted">{t('empty')}</p>
        <p className="text-xs text-muted">{t('emptyHint')}</p>
        <a
          href="/firstrun/workspace"
          className="inline-flex items-center gap-1 text-sm text-primary-ink hover:underline"
        >
          {t('linkCta')}
        </a>
      </div>
    );
  }

  // O vínculo existe mesmo quando a leitura falha: `project_id` está gravado
  // aqui. Dizer "nenhum workspace vinculado" numa queda de rede seria a mesma
  // mentira que esta tela contava antes.
  if (!workspace) {
    return (
      <div className="space-y-2">
        <Row label={t('linkedLabel')} value={projectId} mono />
        <p className="text-muted">{t('unavailable')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Row label={t('linkedLabel')} value={workspace.projectName ?? workspace.projectId} />
      <Row label="project_id" value={workspace.projectId} mono />
      <div className="space-y-1 pt-1">
        <p className="text-xs text-muted">{t('membersLabel')}</p>
        {workspace.members.map((member) => {
          const RoleIcon = ROLE_ICONS[member.role] ?? Users;
          return (
            <div
              key={member.userId}
              className="flex items-center gap-3 rounded-sm border border-border p-3"
            >
              <RoleIcon className="h-4 w-4 text-secondary" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate font-medium">
                  {member.displayName ?? member.email}
                </div>
                <div className="truncate text-xs text-muted">
                  {member.email} · {member.role}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">{t('manageHint')}</p>
    </div>
  );
}
