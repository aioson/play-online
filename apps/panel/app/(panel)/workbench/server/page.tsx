import { ServerViewShell } from '../../../../components/features/workbench/ServerView.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-14) — Dados › Visão do
// servidor. The route group's layout sends a visitor without a session to the
// login; everything the page reads and changes goes through the
// session-checked Server Actions in `lib/server-view-actions.ts`, and nothing
// is listed before the reauthentication of this session.

export const dynamic = 'force-dynamic';

export default function ServerViewPage() {
  return <ServerViewShell />;
}
