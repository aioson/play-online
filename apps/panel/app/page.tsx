import { redirect } from 'next/navigation';
import { prisma } from '../lib/db.js';
import { PrismaInstallationStore } from '../lib/installation-store.js';
import { getSession } from '../lib/session.js';
import { PrismaOwnerSessionStore } from '../lib/session-store.js';

// Phase 3 (panel-ui-core, slice 30) — entry page.
// AC-PUC-01 redirect logic:
//   1. Installation null → /firstrun
//   2. session.sessionId null → /login
//   3. session inactive/expired → clear cookie + /login
//   4. otherwise → /apps
export default async function HomePage(): Promise<never> {
  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) redirect('/firstrun');

  const session = await getSession();
  if (!session.sessionId) redirect('/login');

  const sessionStore = new PrismaOwnerSessionStore(prisma);
  const active = await sessionStore.findActiveBySessionId(
    session.sessionId,
    new Date(),
  );
  if (!active) {
    session.destroy();
    redirect('/login');
  }

  redirect('/apps');
}
