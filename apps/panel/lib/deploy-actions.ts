'use server';

import { mutationCall } from './internal-api.js';

export async function triggerDeploy(slug: string): Promise<{ ok: boolean; commitHash?: string; errorMessage?: string }> {
  try {
    const result = await mutationCall<{ ok: boolean; commitHash?: string; errorMessage?: string }>(
      'deploy.trigger',
      { slug },
    );
    if (!result.ok) {
      return { ok: false, errorMessage: result.errorMessage };
    }
    return result.data;
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : 'deploy failed' };
  }
}
