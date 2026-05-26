'use client';

import { ExternalLink, Settings } from 'lucide-react';
import Link from 'next/link';

export interface AppLauncherTileProps {
  slug: string;
  version: string;
  status: 'installing' | 'running' | 'stopped' | 'error' | 'uninstalling';
  domain: string | null;
  port: number | null;
}

const STATUS_DOT: Record<string, string> = {
  running: 'bg-app-running',
  installing: 'bg-install-pending animate-pulse',
  uninstalling: 'bg-install-pending animate-pulse',
  stopped: 'bg-app-idle',
  error: 'bg-danger',
};

const STATUS_LABEL: Record<string, string> = {
  running: 'Online',
  installing: 'Instalando',
  uninstalling: 'Removendo',
  stopped: 'Offline',
  error: 'Erro',
};

export function AppLauncherTile({ slug, version, status, domain, port }: AppLauncherTileProps) {
  const appUrl = domain
    ? `https://${domain}`
    : port
      ? `http://localhost:${port}`
      : null;

  const initial = slug.charAt(0).toUpperCase();

  return (
    <div className="group relative flex flex-col items-center rounded-lg border border-border bg-card p-5 transition-all hover:border-border-hover hover:bg-card-hover hover:shadow-md">
      {/* App icon / initial */}
      {appUrl && status === 'running' ? (
        <a
          href={appUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-16 w-16 items-center justify-center rounded-lg bg-primary/10 text-2xl font-bold text-primary transition-transform group-hover:scale-105"
        >
          {initial}
        </a>
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-subtle text-2xl font-bold text-muted">
          {initial}
        </div>
      )}

      {/* App name */}
      <h3 className="mt-3 text-sm font-semibold truncate max-w-full">{slug}</h3>

      {/* Version */}
      <span className="mt-0.5 font-mono text-[10px] text-muted">v{version}</span>

      {/* Status */}
      <div className="mt-2 flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status] ?? 'bg-muted'}`} />
        <span className="text-[11px] text-secondary">{STATUS_LABEL[status] ?? status}</span>
      </div>

      {/* Open link */}
      {appUrl && status === 'running' && (
        <a
          href={appUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center gap-1 rounded-sm bg-primary px-3 py-1.5 text-xs font-medium text-primary-fg transition-opacity hover:opacity-90"
        >
          <ExternalLink className="h-3 w-3" />
          Abrir
        </a>
      )}

      {/* Admin link */}
      <Link
        href={`/apps/${slug}`}
        className="absolute right-2 top-2 rounded-sm p-1.5 text-muted opacity-0 transition-opacity hover:bg-subtle hover:text-fg group-hover:opacity-100"
        title="Administrar"
      >
        <Settings className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
