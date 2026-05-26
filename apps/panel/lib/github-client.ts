import { prisma } from './db.js';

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
  login: string;
  avatarUrl: string | null;
  connectedAt: Date;
}

export async function getGitHubConnection(): Promise<GitHubConnectionInfo | null> {
  const conn = await prisma.gitHubConnection.findFirst();
  if (!conn) return null;
  return {
    login: conn.githubLogin,
    avatarUrl: conn.avatarUrl,
    connectedAt: conn.connectedAt,
  };
}

export async function getGitHubAccessToken(): Promise<string | null> {
  const conn = await prisma.gitHubConnection.findFirst();
  return conn?.accessToken ?? null;
}

export async function listGitHubRepos(): Promise<GitHubRepo[]> {
  const token = await getGitHubAccessToken();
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

export async function disconnectGitHub(): Promise<void> {
  await prisma.gitHubConnection.deleteMany();
}
