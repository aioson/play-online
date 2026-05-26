'use server';

import { redirect } from 'next/navigation';
import { disconnectGitHub } from './github-client.js';

export async function disconnectGitHubAction(): Promise<void> {
  await disconnectGitHub();
  redirect('/install');
}
