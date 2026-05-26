export interface WidgetMetric {
  label: string;
  value: string | number;
  trend?: 'up' | 'down' | 'neutral';
}

export interface WidgetQuickAction {
  label: string;
  href: string;
}

export interface WidgetData {
  slug: string;
  title: string;
  icon?: string;
  color?: string;
  mode: 'data' | 'iframe';
  metrics?: WidgetMetric[];
  quickActions?: WidgetQuickAction[];
  iframeUrl?: string;
  iframeHeight?: number;
}

export interface AppWidgetResult {
  slug: string;
  port: number;
  status: string;
  displayIcon: string | null;
  displayColor: string | null;
  widget: WidgetData | null;
  error: string | null;
}

export async function fetchWidgetData(
  slug: string,
  port: number,
): Promise<WidgetData | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/aioson-play/widget`, {
      signal: AbortSignal.timeout(3000),
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data as WidgetData;
  } catch {
    return null;
  }
}

export async function fetchAllWidgets(
  apps: Array<{ slug: string; port: number; status: string; displayIcon: string | null; displayColor: string | null }>,
): Promise<AppWidgetResult[]> {
  const results = await Promise.allSettled(
    apps.map(async (app) => {
      if (app.status !== 'running') {
        return { ...app, widget: null, error: 'offline' };
      }
      const widget = await fetchWidgetData(app.slug, app.port);
      return { ...app, widget, error: null };
    }),
  );

  return results.map((r, i) =>
    r.status === 'fulfilled'
      ? r.value
      : { ...apps[i]!, widget: null, error: 'fetch_failed' },
  );
}
