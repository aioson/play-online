import { handleWorkbenchPost } from '../../../../lib/workbench-route.js';

// bancos-gerenciados (AC-bgr-02) — "Cancelar": the core interrupts the
// statement of this session's tab on the server.
export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return handleWorkbenchPost(request, 'cancel');
}
