import { prisma } from './db.js';
import { openGitHubToken } from './github-token.js';

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  description: string | null;
  default_branch: string;
  updated_at: string;
  language: string | null;
}

export interface GitHubConnectionInfo {
  id: string;
  login: string;
  avatarUrl: string | null;
  isActive: boolean;
  connectedAt: Date;
}

export async function getGitHubConnections(): Promise<GitHubConnectionInfo[]> {
  const rows = await prisma.gitHubConnection.findMany({
    orderBy: { connectedAt: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id.toString(),
    login: r.githubLogin,
    avatarUrl: r.avatarUrl,
    isActive: r.isActive,
    connectedAt: r.connectedAt,
  }));
}

export async function getActiveGitHubConnection(): Promise<GitHubConnectionInfo | null> {
  const row = await prisma.gitHubConnection.findFirst({
    where: { isActive: true },
    orderBy: { connectedAt: 'desc' },
  });
  if (!row) return null;
  return {
    id: row.id.toString(),
    login: row.githubLogin,
    avatarUrl: row.avatarUrl,
    isActive: row.isActive,
    connectedAt: row.connectedAt,
  };
}

export async function getGitHubAccessToken(login?: string): Promise<string | null> {
  const conn = login
    ? await prisma.gitHubConnection.findFirst({ where: { githubLogin: login } })
    : await prisma.gitHubConnection.findFirst({ where: { isActive: true }, orderBy: { connectedAt: 'desc' } });
  return conn ? openGitHubToken(conn.accessToken) : null;
}

export async function switchActiveAccount(login: string): Promise<void> {
  await prisma.$transaction([
    prisma.gitHubConnection.updateMany({ data: { isActive: false } }),
    prisma.gitHubConnection.update({
      where: { githubLogin: login },
      data: { isActive: true },
    }),
  ]);
}

export async function disconnectGitHub(login: string): Promise<void> {
  await prisma.gitHubConnection.delete({ where: { githubLogin: login } });
  // If we deleted the active one, activate the most recent remaining
  const remaining = await prisma.gitHubConnection.findFirst({
    orderBy: { connectedAt: 'desc' },
  });
  if (remaining && !remaining.isActive) {
    await prisma.gitHubConnection.update({
      where: { id: remaining.id },
      data: { isActive: true },
    });
  }
}

export async function listGitHubRepos(login?: string): Promise<GitHubRepo[]> {
  const token = await getGitHubAccessToken(login);
  if (!token) return [];

  const repos: GitHubRepo[] = [];
  let page = 1;

  while (page <= 5) {
    const res = await fetch(
      `https://api.github.com/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
        },
      },
    );
    if (!res.ok) break;
    const batch = (await res.json()) as GitHubRepo[];
    repos.push(...batch);
    if (batch.length < 100) break;
    page++;
  }

  return repos;
}
