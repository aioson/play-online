import type { ActionResult } from './workbench-actions.js';

// bancos-gerenciados (AC-bgr-02) — the browser side of the two workbench
// route handlers (`/api/workbench/execute`, `/api/workbench/cancel`). Plain
// `fetch`, so a cancel is sent while the command it stops is still running.
// A lost session goes to the login, like the Server Actions do.

export async function postWorkbench<T>(kind: 'execute' | 'cancel', body: Record<string, unknown>): Promise<ActionResult<T> & { code?: string }> {
  let response: Response;
  try {
    response = await fetch(`/api/workbench/${kind}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) };
  }
  if (response.status === 401) {
    window.location.assign('/login');
    return { ok: false, errorMessage: 'unauthorized', code: 'UNAUTHORIZED' };
  }
  const json = (await response.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!response.ok) {
    return { ok: false, errorMessage: json?.message ?? json?.error ?? `HTTP ${response.status}`, ...(json?.error ? { code: json.error } : {}) };
  }
  return { ok: true, data: json as T };
}
