import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '../../../lib/session.js';
import { getGitHubConnection, listGitHubRepos } from '../../../lib/github-client.js';
import { GitHubRepoList } from '../../../components/features/GitHubRepoList.js';
import { GitHubConnectButton } from '../../../components/features/GitHubConnectButton.js';
import { installFromGitHub } from '../../../lib/install-actions.js';
import { disconnectGitHubAction } from '../../../lib/github-actions.js';

export const dynamic = 'force-dynamic';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';

export default async function InstallIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await getSession();
  if (session.installSessionId) {
    redirect(`/install/stream?sessionId=${session.installSessionId}`);
  }

  const t = await getTranslations('wizard');
  const params = await searchParams;
  const connection = await getGitHubConnection();
  const repos = connection ? await listGitHubRepos() : [];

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
          Erro: {params.error}
        </div>
      )}

      {params.github === 'connected' && (
        <div className="rounded-sm border border-success/30 bg-success/5 p-3 text-sm text-success">
          GitHub conectado com sucesso!
        </div>
      )}

      {!connection ? (
        <GitHubConnectButton oauthUrl={oauthUrl} />
      ) : (
        <GitHubRepoList
          connection={{ login: connection.login, avatarUrl: connection.avatarUrl }}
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
          disconnectAction={disconnectGitHubAction}
        />
      )}
    </div>
  );
}
