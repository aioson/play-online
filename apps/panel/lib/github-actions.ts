'use server';

import { redirect } from 'next/navigation';
import { disconnectGitHub, switchActiveAccount } from './github-client.js';

export async function disconnectGitHubAction(formData: FormData): Promise<void> {
  const login = formData.get('login');
  if (typeof login === 'string' && login) {
    await disconnectGitHub(login);
  }
  redirect('/install');
}

export async function switchGitHubAccountAction(formData: FormData): Promise<void> {
  const login = formData.get('login');
  if (typeof login === 'string' && login) {
    await switchActiveAccount(login);
  }
  redirect('/install');
}
