'use client';

import { ExternalLink, Settings } from 'lucide-react';
import Link from 'next/link';

import { AppOriginBadge, type AppOrigin } from './AppOriginBadge.js';

export interface AppLauncherTileProps {
  slug: string;
  version: string;
  status: 'installing' | 'running' | 'stopped' | 'error' | 'uninstalling';
  domain: string | null;
  port: number | null;
  /** play-desktop-vps-bridge (AC-pdvb-34): where the app came from, with its translated label. */
  origin?: AppOrigin;
  originLabel?: string;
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

export function AppLauncherTile({ slug, version, status, domain, port, origin, originLabel }: AppLauncherTileProps) {
  const appUrl = domain
    ? `https://${domain}`
    : port
      ? `http://localhost:${port}`
      : null;

  const displayUrl = domain
    ? domain
    : port
      ? `localhost:${port}`
      : null;

  const initial = slug.charAt(0).toUpperCase();
  const isClickable = appUrl !== null;

  return (
    <div className="group relative flex flex-col items-center rounded-lg border border-border bg-card p-5 transition-all hover:border-border-hover hover:bg-card-hover hover:shadow-md">
      {/* App icon / initial */}
      {isClickable ? (
        <a
          href={appUrl!}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex h-16 w-16 items-center justify-center rounded-lg text-2xl font-bold transition-transform group-hover:scale-105 ${
            status === 'running'
              ? 'bg-primary/10 text-primary-ink'
              : 'bg-subtle text-secondary'
          }`}
        >
          {initial}
        </a>
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-subtle text-2xl font-bold text-muted">
          {initial}
        </div>
      )}

      {/* App name */}
      <h3 className="mt-3 max-w-full truncate text-sm font-semibold">{slug}</h3>
      {origin && originLabel && (
        <span className="mt-1">
          <AppOriginBadge origin={origin} label={originLabel} />
        </span>
      )}

      {/* URL */}
      {displayUrl && (
        <span className="mt-0.5 max-w-full truncate font-mono text-[10px] text-muted">
          {displayUrl}
        </span>
      )}

      {/* Version */}
      <span className="font-mono text-[10px] text-label">v{version}</span>

      {/* Status */}
      <div className="mt-2 flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status] ?? 'bg-muted'}`} />
        <span className="text-[11px] text-secondary">{STATUS_LABEL[status] ?? status}</span>
      </div>

      {/* Action button */}
      {isClickable && (
        <a
          href={appUrl!}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-3 flex items-center gap-1 rounded-sm px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 ${
            status === 'running'
              ? 'bg-primary text-primary-fg'
              : 'border border-border bg-card text-secondary hover:bg-card-hover'
          }`}
        >
          <ExternalLink className="h-3 w-3" />
          Abrir
        </a>
      )}

      {/* Admin link — painel-peles (CAP-pp-nav-active-state, AC-pp-17).
          Ficava em `opacity-0` até o `group-hover`, o que é o mesmo que não
          existir para quem navega por teclado ou toca a tela: num celular não
          há ponteiro que revele. Agora está sempre visível, e o alvo mede 44px
          no toque mesmo com o ícone pequeno. */}
      <Link
        href={`/apps/${slug}`}
        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-fg"
        title="Administrar"
      >
        <Settings className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
