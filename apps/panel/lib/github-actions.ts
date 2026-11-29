'use server';

import { redirect } from 'next/navigation';
import { prisma } from './db.js';
import { disconnectGitHub, switchActiveAccount } from './github-client.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// SF-canal-repositorio-06 — toda Server Action é um POST público: o layout protege
// a página, não a action. Sem sessão ativa do dono, nenhuma conta muda.
async function requireOwner(): Promise<void> {
  const session = await getSession();
  const active = session.sessionId
    ? await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date())
    : null;
  if (!active) redirect('/login');
}

export async function disconnectGitHubAction(formData: FormData): Promise<void> {
  await requireOwner();
  const login = formData.get('login');
  if (typeof login === 'string' && login) {
    await disconnectGitHub(login);
  }
  redirect('/repository');
}

export async function switchGitHubAccountAction(formData: FormData): Promise<void> {
  await requireOwner();
  const login = formData.get('login');
  if (typeof login === 'string' && login) {
    await switchActiveAccount(login);
  }
  redirect('/repository');
}
