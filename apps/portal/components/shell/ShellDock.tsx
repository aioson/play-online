'use client';

import { Settings, Plus, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type { InstalledApp } from './shell-types.js';
import { useShell } from './ShellRoot.js';

const STATUS_DOT: Record<string, string> = {
  running: 'var(--color-app-running, 34 197 94)',
  stopped: 'var(--color-app-idle, 59 130 246)',
  error: 'var(--color-danger, 239 68 68)',
};

export function ShellDock({
  apps,
  domain,
  visible,
}: {
  apps: InstalledApp[];
  domain?: string;
  visible: boolean;
}) {
  const { state, openApp } = useShell();
  const [peeking, setPeeking] = useState(false);
  const panelUrl = domain ? `https://play.${domain}` : 'http://localhost:3003';

  const show = visible || peeking;

  const handleOpenApp = (app: InstalledApp) => {
    const appUrl = domain
      ? `https://${app.slug}.${domain}`
      : `http://localhost:${app.port}`;

    openApp({
      slug: app.slug,
      title: app.slug,
      appUrl,
      icon: app.displayIcon ?? undefined,
      color: app.displayColor ?? undefined,
      status: app.status,
    });
  };

  const isOpen = (slug: string) => state.windows.some((w) => w.slug === slug);

  return (
    <>
      {/* Peek trigger */}
      {!show && (
        <button
          className="os-dock-peek"
          onPointerEnter={() => setPeeking(true)}
        >
          <ChevronUp className="h-4 w-4" />
        </button>
      )}

      {/* Dock */}
      <div
        className={`os-dock ${show ? 'visible' : 'hidden'}`}
        onPointerLeave={() => { if (!visible) setPeeking(false); }}
      >
        {/* App icons */}
        {apps.map((app) => {
          const initial = app.slug.charAt(0).toUpperCase();
          const running = app.status === 'running';
          const opened = isOpen(app.slug);

          return (
            <button
              key={app.slug}
              className="os-dock-icon"
              onClick={() => handleOpenApp(app)}
              title={app.slug}
            >
              <div
                className="os-dock-icon-face"
                style={{ backgroundColor: app.displayColor || 'rgb(var(--color-primary))' }}
              >
                {initial}
              </div>
              {running && (
                <span className={`os-dock-icon-dot ${opened ? 'open' : ''}`} />
              )}
            </button>
          );
        })}

        {/* Separator */}
        <div className="os-dock-sep" />

        {/* Utilities */}
        <a
          href={`${panelUrl}/install`}
          target="_blank"
          rel="noopener noreferrer"
          className="os-dock-icon"
          title="Instalar app"
        >
          <div className="os-dock-icon-face os-dock-icon-util">
            <Plus className="h-5 w-5" />
          </div>
        </a>

        <a
          href={panelUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="os-dock-icon"
          title="Administração"
        >
          <div className="os-dock-icon-face os-dock-icon-util">
            <Settings className="h-5 w-5" />
          </div>
        </a>
      </div>
    </>
  );
}
