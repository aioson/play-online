import { WorkbenchShell } from '../../../components/features/workbench/WorkbenchShell.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-01, AC-bgr-06) — Dados ›
// Bancada. `?db=<key>` comes from "Abrir na bancada" on the app card and
// selects that database. Everything the page reads goes through the
// session-checked Server Actions in `lib/workbench-actions.ts`; the route
// group's layout already sends a visitor without a session to the login.

export const dynamic = 'force-dynamic';

export default async function WorkbenchPage({ searchParams }: { searchParams: Promise<{ db?: string | string[] }> }) {
  const { db } = await searchParams;
  const key = typeof db === 'string' && /^(app:[a-z0-9][a-z0-9-]{0,63}|container:\d{1,19})$/.test(db) ? db : undefined;
  return <WorkbenchShell {...(key ? { initialDatabaseKey: key } : {})} />;
}
