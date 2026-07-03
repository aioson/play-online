import { access, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';

export async function validateVolumeRoot(path: string): Promise<{ ok: true } | { ok: false; detail: string }> {
  try {
    await mkdir(path, { recursive: true });
    await access(path, constants.R_OK | constants.W_OK);
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}
