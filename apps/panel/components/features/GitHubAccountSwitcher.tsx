'use client';

import { GitBranch, Check, Plus, X } from 'lucide-react';

interface Connection {
  id: string;
  login: string;
  avatarUrl: string | null;
  isActive: boolean;
}

interface GitHubAccountSwitcherProps {
  connections: Connection[];
  activeLogin: string | null;
  oauthUrl: string | null;
  switchAction: (formData: FormData) => Promise<void>;
  disconnectAction: (formData: FormData) => Promise<void>;
}

export function GitHubAccountSwitcher({
  connections,
  activeLogin,
  oauthUrl,
  switchAction,
  disconnectAction,
}: GitHubAccountSwitcherProps) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto rounded-md border border-border bg-card p-2">
      <GitBranch className="ml-1 h-4 w-4 shrink-0 text-muted" />

      {connections.map((conn) => (
        <div key={conn.id} className="flex items-center gap-1">
          <form action={switchAction}>
            <input type="hidden" name="login" value={conn.login} />
            <button
              type="submit"
              className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-sm transition-colors ${
                conn.login === activeLogin
                  ? 'bg-primary/10 text-primary-ink font-medium'
                  : 'text-secondary hover:bg-card-hover hover:text-fg'
              }`}
            >
              {conn.avatarUrl && (
                <img src={conn.avatarUrl} alt="" className="h-5 w-5 rounded-full" />
              )}
              @{conn.login}
              {conn.login === activeLogin && <Check className="h-3 w-3" />}
            </button>
          </form>
          <form action={disconnectAction}>
            <input type="hidden" name="login" value={conn.login} />
            <button
              type="submit"
              className="rounded-sm p-1 text-muted hover:bg-danger/10 hover:text-danger"
              title={`Desconectar @${conn.login}`}
            >
              <X className="h-3 w-3" />
            </button>
          </form>
        </div>
      ))}

      {oauthUrl && (
        <a
          href={oauthUrl}
          className="flex items-center gap-1 rounded-sm border border-dashed border-border-hover px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-primary-ink hover:text-primary-ink"
          title="Conectar outra conta GitHub"
        >
          <Plus className="h-3 w-3" />
          Conta
        </a>
      )}
    </div>
  );
}
