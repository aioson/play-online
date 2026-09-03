'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Globe, Search, Loader2 } from 'lucide-react';
import { Button } from '../ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.js';

interface RepoItem {
  id: number;
  name: string;
  fullName: string;
  isPrivate: boolean;
  description: string | null;
  defaultBranch: string;
  updatedAt: string;
  language: string | null;
}

interface GitHubRepoListProps {
  connection: { login: string; avatarUrl: string | null };
  repos: RepoItem[];
  installAction: (data: { repoUrl: string; branch: string; slug: string }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function GitHubRepoList({ connection, repos, installAction }: GitHubRepoListProps) {
  const router = useRouter();
  const [filter, setFilter] = useState('');
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = repos.filter(
    (r) =>
      r.name.toLowerCase().includes(filter.toLowerCase()) ||
      (r.description?.toLowerCase().includes(filter.toLowerCase()) ?? false),
  );

  const handleInstall = (repo: RepoItem) => {
    setError(null);
    setInstalling(repo.fullName);
    startTransition(async () => {
      const res = await installAction({
        repoUrl: `https://github.com/${repo.fullName}.git`,
        branch: repo.defaultBranch,
        slug: repo.name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-|-$/g, ''),
      });
      if (res.ok) {
        router.push('/apps');
        router.refresh();
      } else {
        setError(res.errorMessage ?? 'Falha na instalação');
        setInstalling(null);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          Repositórios de @{connection.login}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar repositório..."
            className="w-full rounded-sm border border-border bg-subtle py-2 pl-9 pr-3 text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus"
          />
        </div>

        {error && (
          <div className="rounded-sm border border-danger/30 bg-danger/5 p-2 text-sm text-danger">
            {error}
          </div>
        )}

        <div className="max-h-[28rem] space-y-1 overflow-y-auto">
          {filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-muted">
              {repos.length === 0 ? 'Nenhum repositório encontrado.' : 'Nenhum resultado para essa busca.'}
            </p>
          )}

          {filtered.map((repo) => (
            <div
              key={repo.id}
              className="flex items-center justify-between rounded-sm border border-border p-3 transition-colors hover:bg-card-hover"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {repo.isPrivate ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-warning" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <span className="truncate text-sm font-medium">{repo.name}</span>
                  {repo.language && (
                    <span className="shrink-0 rounded-sm bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-label">
                      {repo.language}
                    </span>
                  )}
                </div>
                {repo.description && (
                  <p className="mt-0.5 truncate pl-5 text-xs text-muted">{repo.description}</p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => handleInstall(repo)}
                disabled={isPending}
                className="ml-3 shrink-0"
              >
                {installing === repo.fullName ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Deploy'
                )}
              </Button>
            </div>
          ))}
        </div>

        <p className="text-center text-[11px] text-muted">
          {repos.length} repositório{repos.length !== 1 ? 's' : ''}
        </p>
      </CardContent>
    </Card>
  );
}
