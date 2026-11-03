import { RedisWorkbenchShell } from '../../../../components/features/workbench/RedisWorkbench.js';
import { getRedisOverviewAction, type RedisServer } from '../../../../lib/redis-workbench-actions.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32, AC-bgr-35) — Dados ›
// Redis. The route group's layout sends a visitor without a session to the
// login; everything the page reads and changes goes through the
// session-checked Server Actions in `lib/redis-workbench-actions.ts`. The app
// card opens it on the app's prefix (`?prefix=<slug>`), Serviços on the queue
// (`?server=queue`).

export const dynamic = 'force-dynamic';

export default async function RedisWorkbenchPage({ searchParams }: { searchParams: Promise<{ server?: string; prefix?: string }> }) {
  const params = await searchParams;
  const overview = await getRedisOverviewAction();
  const server: RedisServer = params.server === 'queue' || params.server === 'fila' ? 'queue' : 'cache';
  if (!overview.ok) {
    return <RedisWorkbenchShell overview={{ form: 'vps', servers: [], prefixes: [], seals: {} }} server={server} prefix={null} unavailable />;
  }
  const wanted = params.prefix ? `${params.prefix.replace(/:$/, '')}:` : null;
  const prefix = overview.data.prefixes.find((row) => row.prefix === wanted)?.prefix ?? overview.data.prefixes[0]?.prefix ?? null;
  return <RedisWorkbenchShell overview={overview.data} server={server} prefix={prefix} />;
}
