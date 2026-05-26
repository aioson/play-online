'use client';

import { useEffect, useState, useCallback } from 'react';
import { TrendingUp, TrendingDown, Minus, ExternalLink, Activity, RefreshCw } from 'lucide-react';
import type { InstalledApp } from './shell-types.js';
import type { WidgetData } from '../../lib/widget-fetcher.js';
import { useShell } from './ShellRoot.js';
import { AppWindow } from './AppWindow.js';

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function TrendIcon({ trend }: { trend?: string }) {
  if (trend === 'up') return <TrendingUp className="h-3 w-3 text-success" />;
  if (trend === 'down') return <TrendingDown className="h-3 w-3 text-danger" />;
  return <Minus className="h-3 w-3 text-muted" />;
}

export function ShellWorkspace({
  apps,
  domain,
}: {
  apps: InstalledApp[];
  domain?: string;
}) {
  const { state, openApp } = useShell();
  const [widgets, setWidgets] = useState<Record<string, WidgetData | null>>({});
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const visibleWindows = state.windows.filter((w) => !w.isMinimized);
  const isEmpty = visibleWindows.length === 0;

  const fetchWidgets = useCallback(() => {
    setRefreshing(true);
    const running = apps.filter((a) => a.status === 'running' && a.port > 0);
    const fetches = running.map((app) =>
      fetch(`http://127.0.0.1:${app.port}/api/aioson-play/widget`, {
        signal: AbortSignal.timeout(3000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setWidgets((prev) => ({ ...prev, [app.slug]: data })))
        .catch(() => setWidgets((prev) => ({ ...prev, [app.slug]: null }))),
    );
    Promise.allSettled(fetches).then(() => {
      setRefreshing(false);
      setLastRefresh(new Date());
    });
  }, [apps]);

  useEffect(() => { fetchWidgets(); }, [fetchWidgets]);

  useEffect(() => {
    const id = setInterval(fetchWidgets, 30_000);
    return () => clearInterval(id);
  }, [fetchWidgets]);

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

  const runningApps = apps.filter((a) => a.status === 'running');
  const stoppedApps = apps.filter((a) => a.status !== 'running');

  return (
    <div className="os-workspace">
      {isEmpty && (
        <div className="os-home">
          <div className="os-home-dashboard">
            {/* Greeting + stats bar */}
            <div className="os-home-header">
              <div>
                <h1 className="os-home-greeting">{getGreeting()}</h1>
                <p className="os-home-stats">
                  {runningApps.length} app{runningApps.length !== 1 ? 's' : ''} online
                  {stoppedApps.length > 0 && <span className="os-home-stats-muted"> · {stoppedApps.length} offline</span>}
                </p>
              </div>
              <button
                className="os-home-refresh"
                onClick={fetchWidgets}
                disabled={refreshing}
                title="Atualizar widgets"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'os-spinning' : ''}`} />
              </button>
            </div>

            {/* Widget grid */}
            <div className="os-widget-grid">
              {apps.map((app) => {
                const widget = widgets[app.slug];
                const isRunning = app.status === 'running';
                const initial = app.slug.charAt(0).toUpperCase();
                const color = widget?.color || app.displayColor || 'rgb(var(--color-primary))';
                const title = widget?.title || app.slug;
                const metrics = widget?.metrics?.slice(0, 4) ?? [];
                const actions = widget?.quickActions?.slice(0, 3) ?? [];

                const externalUrl = domain
                  ? `https://${app.slug}.${domain}`
                  : `http://localhost:${app.port}`;

                return (
                  <div
                    key={app.slug}
                    className={`os-widget ${isRunning ? '' : 'os-widget-offline'}`}
                  >
                    {/* Widget header */}
                    <div className="os-widget-header">
                      <button
                        className="os-widget-icon-btn"
                        onClick={() => handleOpenApp(app)}
                        title={`Abrir ${title}`}
                      >
                        <div className="os-widget-icon" style={{ backgroundColor: color }}>
                          {initial}
                        </div>
                      </button>
                      <div className="os-widget-info">
                        <button
                          className="os-widget-title"
                          onClick={() => handleOpenApp(app)}
                        >
                          {title}
                        </button>
                        <span className={`os-widget-status ${isRunning ? 'online' : ''}`}>
                          <span className="os-widget-status-dot" />
                          {isRunning ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      {isRunning && (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="os-widget-external"
                          title="Abrir em nova aba"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    {/* Metrics */}
                    <div className="os-widget-body">
                      {metrics.length > 0 ? (
                        <div className="os-widget-metrics">
                          {metrics.map((m, i) => (
                            <div key={i} className="os-widget-metric">
                              <span className="os-widget-metric-label">{m.label}</span>
                              <div className="os-widget-metric-value">
                                <span>{m.value}</span>
                                <TrendIcon trend={m.trend} />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="os-widget-empty">
                          <Activity className="h-5 w-5" />
                          <span>{isRunning ? 'Sem dados do widget' : 'App parado'}</span>
                        </div>
                      )}
                    </div>

                    {/* Quick actions */}
                    {actions.length > 0 && isRunning && (
                      <div className="os-widget-actions">
                        {actions.map((a, i) => (
                          <a
                            key={i}
                            href={`${externalUrl}${a.href}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="os-widget-action-btn"
                          >
                            {a.label}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {state.windows.map((win) => (
        <AppWindow key={win.id} win={win} />
      ))}
    </div>
  );
}
