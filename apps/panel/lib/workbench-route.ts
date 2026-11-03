import { prisma } from './db.js';
import { mutationCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (AC-bgr-02, RULE-bgr-05, AC-bgr-37) — the two workbench
// calls that must run side by side: a command, and the "Cancelar" that stops
// it. Next.js runs a client's Server Actions one after another, so a cancel
// sent as an action would wait for the very command it means to stop. These
// two go through route handlers instead, with the same guarantees as the
// actions: an active owner or co-administrator session, a same-origin
// request, validated input, and the core reached server-side only (the
// internal secret and the session's `x-actor-user` never leave the server).

const DATABASE_KEY = /^(app:[a-z0-9][a-z0-9-]{0,63}|container:\d{1,19})$/;
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_SQL_CHARS = 2 * 1024 * 1024;

export type WorkbenchCall =
  | { procedure: 'sqlWorkbench.execute'; input: { databaseKey: string; tabId: string; sql: string; confirmToken?: string } }
  | { procedure: 'sqlWorkbench.cancel'; input: { tabId: string } };

/** The call a body describes, or `null` when it is malformed. */
export function parseWorkbenchCall(kind: 'execute' | 'cancel', body: unknown): WorkbenchCall | null {
  if (typeof body !== 'object' || body === null) return null;
  const value = body as Record<string, unknown>;
  if (typeof value.tabId !== 'string' || !TAB_ID.test(value.tabId)) return null;
  if (kind === 'cancel') return { procedure: 'sqlWorkbench.cancel', input: { tabId: value.tabId } };
  if (typeof value.databaseKey !== 'string' || !DATABASE_KEY.test(value.databaseKey)) return null;
  if (typeof value.sql !== 'string' || value.sql.length > MAX_SQL_CHARS) return null;
  if (value.confirmToken !== undefined && (typeof value.confirmToken !== 'string' || value.confirmToken.length > 128)) return null;
  return {
    procedure: 'sqlWorkbench.execute',
    input: {
      databaseKey: value.databaseKey,
      tabId: value.tabId,
      sql: value.sql,
      ...(typeof value.confirmToken === 'string' ? { confirmToken: value.confirmToken } : {}),
    },
  };
}

/** A cross-site POST never reaches the core: the Origin, when the browser sends one, must be this host. */
export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function handleWorkbenchPost(request: Request, kind: 'execute' | 'cancel'): Promise<Response> {
  if (!sameOrigin(request.headers.get('origin'), request.headers.get('x-forwarded-host') ?? request.headers.get('host'))) {
    return Response.json({ error: 'cross_origin' }, { status: 403 });
  }
  const session = await getSession();
  const active = session.sessionId ? await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date()) : null;
  if (!active) return Response.json({ error: 'unauthorized' }, { status: 401 });

  const call = parseWorkbenchCall(kind, await request.json().catch(() => null));
  if (!call) return Response.json({ error: 'bad_request' }, { status: 400 });

  const result = await mutationCall(call.procedure, call.input);
  if (!result.ok) return Response.json({ error: result.code ?? 'failed', message: result.errorMessage }, { status: result.status >= 400 ? result.status : 502 });
  return Response.json(result.data);
}
