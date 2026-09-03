'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { GitBranch, Copy, Check, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '../ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.js';

interface GitHubInstallFormProps {
  sshPublicKey: string | null;
  installAction: (data: {
    repoUrl: string;
    branch: string;
    slug: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function GitHubInstallForm({ sshPublicKey, installAction }: GitHubInstallFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [slug, setSlug] = useState('');

  const inferSlug = (url: string) => {
    const match = url.match(/\/([^/]+?)(?:\.git)?$/);
    return match?.[1] ?? '';
  };

  const handleRepoChange = (val: string) => {
    setRepoUrl(val);
    if (!slug || slug === inferSlug(repoUrl)) {
      setSlug(inferSlug(val));
    }
  };

  const handleCopy = async () => {
    if (!sshPublicKey) return;
    await navigator.clipboard.writeText(sshPublicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!repoUrl.trim()) {
      setError('URL do repositório é obrigatória');
      return;
    }
    if (!slug.trim()) {
      setError('Slug do app é obrigatório');
      return;
    }

    startTransition(async () => {
      const normalizedUrl = normalizeGitUrl(repoUrl.trim());
      const res = await installAction({
        repoUrl: normalizedUrl,
        branch: branch.trim() || 'main',
        slug: slug.trim(),
      });
      if (res.ok) {
        router.push('/apps');
        router.refresh();
      } else {
        setError(res.errorMessage ?? 'Falha na instalação');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <GitBranch className="h-4 w-4" />
          Instalar via GitHub
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {sshPublicKey && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-label">
              1. Adicione esta Deploy Key no GitHub
            </label>
            <div className="flex items-start gap-2">
              <code className="flex-1 overflow-x-auto rounded-sm border border-border bg-subtle p-2 font-mono text-[10px] leading-relaxed break-all">
                {sshPublicKey}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="shrink-0 rounded-sm border border-border p-2 text-muted hover:bg-card-hover hover:text-fg"
                title="Copiar chave"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-muted">
              GitHub → Repo → Settings → Deploy keys → Add deploy key (read-only)
            </p>
          </div>
        )}

        {!sshPublicKey && (
          <div className="rounded-sm border border-warning/30 bg-warning/5 p-3 text-xs text-secondary">
            <AlertCircle className="mb-1 inline h-3.5 w-3.5 text-warning" />{' '}
            Nenhuma SSH key gerada. A chave será criada automaticamente ao instalar.
            Depois, copie-a em Settings → SSH Deploy Key e adicione no GitHub.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-label">
              {sshPublicKey ? '2. ' : ''}URL do repositório
            </label>
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => handleRepoChange(e.target.value)}
              placeholder="git@github.com:user/meu-app.git"
              className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 font-mono text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus"
            />
            <p className="mt-1 text-[11px] text-muted">
              SSH: git@github.com:user/repo.git — HTTPS: https://github.com/user/repo
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-label">Branch</label>
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-label">Slug do app</label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="meu-app"
                className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-sm border border-danger/30 bg-danger/5 p-2 text-sm text-danger">
              {error}
            </div>
          )}

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? (
              <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Instalando...</>
            ) : (
              'Instalar app'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function normalizeGitUrl(url: string): string {
  const httpsMatch = url.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?$/);
  if (httpsMatch) {
    return `git@github.com:${httpsMatch[1]}.git`;
  }
  if (url.startsWith('git@')) return url;
  if (url.match(/^[^/]+\/[^/]+$/)) {
    return `git@github.com:${url}.git`;
  }
  return url;
}
