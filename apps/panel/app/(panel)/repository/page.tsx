import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { resolveChannelConfig } from '../../../lib/channel-config.js';
import { getSession } from '../../../lib/session.js';
import { getGitHubConnections, getActiveGitHubConnection, listGitHubRepos } from '../../../lib/github-client.js';
import { GitHubRepoList } from '../../../components/features/GitHubRepoList.js';
import { GitHubConnectButton } from '../../../components/features/GitHubConnectButton.js';
import { GitHubAccountSwitcher } from '../../../components/features/GitHubAccountSwitcher.js';
import { installFromGitHub } from '../../../lib/install-actions.js';
import { disconnectGitHubAction, switchGitHubAccountAction } from '../../../lib/github-actions.js';
import { getWizardSession } from '../../../lib/wizard-actions.js';

// Refoundation Phase 1 (AC-refound-03) — canal "Conectar Repositório".
// O fluxo GitHub (OAuth + lista de repos + deploy inicial) vivia em /install,
// que a refundação devolve ao canal Catálogo. Comportamento inalterado: mesmas
// actions, mesmo pipeline de deploy com DeployLog e rollback.

export const dynamic = 'force-dynamic';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';

export default async function RepositoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  // play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06): com o
  // canal Repositório desligado em `PLAY_CHANNELS`, a rota responde "canal
  // indisponível nesta instalação" (BR-cloud-09) antes de qualquer sessão de
  // wizard ou chamada GitHub — nada aqui monta URL de OAuth nem lista repos,
  // e nenhuma ação do painel religa o canal (RULE-cloud-04).
  const channelConfig = resolveChannelConfig(process.env);
  if (!channelConfig.repositoryEnabled) {
    const t = await getTranslations('repository.unavailable');
    return (
      <div className="mx-auto max-w-2xl space-y-2 text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('body')}</p>
      </div>
    );
  }

  const session = await getSession();
  // Só uma instalação ainda em execução justifica o desvio para o stream. Com
  // uma sessão já terminada, este desvio trancaria o canal Repositório —
  // mesmo problema do Catálogo.
  if (session.installSessionId) {
    const pending = await getWizardSession(session.installSessionId);
    if (pending.ok && pending.data.step === 'installing') {
      redirect(`/install/stream?sessionId=${session.installSessionId}`);
    }
  }

  const t = await getTranslations('repository');
  const params = await searchParams;
  const connections = await getGitHubConnections();
  const activeConnection = await getActiveGitHubConnection();
  const repos = activeConnection ? await listGitHubRepos(activeConnection.login) : [];

  const playDomain = process.env.PLAY_ONLINE_DOMAIN;
  const callbackBase = playDomain
    ? `https://play.${playDomain}`
    : 'http://localhost:3003';
  const oauthUrl = GITHUB_CLIENT_ID
    ? `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&scope=repo&redirect_uri=${encodeURIComponent(`${callbackBase}/api/github/callback`)}`
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
      </header>

      {params.error && (
        <div className="rounded-sm border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          {t('error', { message: params.error })}
        </div>
      )}

      {params.github === 'connected' && (
        <div className="rounded-sm border border-success/30 bg-success/5 p-3 text-sm text-success">
          {t('connected', { account: params.account ?? '' })}
        </div>
      )}

      {connections.length > 0 && (
        <GitHubAccountSwitcher
          connections={connections}
          activeLogin={activeConnection?.login ?? null}
          oauthUrl={oauthUrl}
          switchAction={switchGitHubAccountAction}
          disconnectAction={disconnectGitHubAction}
        />
      )}

      {connections.length === 0 ? (
        <GitHubConnectButton
          oauthUrl={oauthUrl}
          callbackUrl={`${callbackBase}/api/github/callback`}
          envPath={`${process.env.AIOSON_PLAY_ONLINE_ROOT ?? '/opt/aioson/play-online'}/.env`}
        />
      ) : activeConnection ? (
        <GitHubRepoList
          connection={{ login: activeConnection.login, avatarUrl: activeConnection.avatarUrl }}
          repos={repos.map((r) => ({
            id: r.id,
            name: r.name,
            fullName: r.full_name,
            isPrivate: r.private,
            description: r.description,
            defaultBranch: r.default_branch,
            updatedAt: r.updated_at,
            language: r.language,
          }))}
          installAction={installFromGitHub}
        />
      ) : null}
    </div>
  );
}
