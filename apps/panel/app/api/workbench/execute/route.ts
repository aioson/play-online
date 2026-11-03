import { handleWorkbenchPost } from '../../../../lib/workbench-route.js';

// bancos-gerenciados (AC-bgr-02) — one command in one tab. A route handler,
// not a Server Action, so "Cancelar" can reach the core while it runs.
export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return handleWorkbenchPost(request, 'execute');
}
