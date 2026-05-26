'use server';

import { internalApi } from './internal-api.js';

export async function triggerDeploy(slug: string): Promise<{ ok: boolean; commitHash?: string; errorMessage?: string }> {
  try {
    const result = await internalApi('deploy.trigger', { slug });
    return result as { ok: boolean; commitHash?: string; errorMessage?: string };
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : 'deploy failed' };
  }
}
