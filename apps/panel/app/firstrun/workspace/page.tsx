import { redirect } from 'next/navigation';
import { prisma } from '../../../lib/db.js';
import { PrismaInstallationStore } from '../../../lib/installation-store.js';
import { getSession } from '../../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../../lib/session-store.js';
import { WorkspaceSelector } from '../../../components/features/WorkspaceSelector.js';
import { linkWorkspaceAction } from '../../../lib/auth-actions.js';

export default async function WorkspacePage() {
  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) redirect('/firstrun');

  const session = await getSession();
  if (!session.sessionId) redirect('/firstrun');

  const sessionStore = new PrismaOwnerSessionStore(prisma);
  const active = await sessionStore.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/firstrun');

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-md space-y-6">
        <header className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">Vincular Workspace</h1>
          <p className="text-sm text-muted">
            Escolha um workspace do aioson.com para vincular ao seu Play Online.
            Membros do workspace poderão acessar este painel como co-administradores.
          </p>
        </header>

        <WorkspaceSelector linkAction={linkWorkspaceAction} />

        <div className="text-center">
          <a href="/apps" className="text-sm text-muted hover:text-fg">
            Pular por agora →
          </a>
        </div>
      </div>
    </main>
  );
}
