import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-20, RULE-pdvb-17) —
// the Play's credential is never stored: the installer keeps only its sha256
// in a root file mounted read-only into this container, and every call is
// checked against it. The file is re-read when it changes, so the
// "Reconectar" of Phase 7 swaps the credential without restarting anything.

export const DEFAULT_CREDENTIAL_HASH_FILE = '/run/aioson-play-api/credential.sha256';

export class PlayCredentialVerifier {
  private cache: { mtimeMs: number; hash: Buffer | null } | null = null;

  constructor(private readonly file: string = DEFAULT_CREDENTIAL_HASH_FILE) {}

  /** True only for `Authorization: Bearer <credential>` whose sha256 is the stored one. */
  async verify(authorization: string | undefined): Promise<boolean> {
    const presented = /^Bearer ([0-9A-Za-z._~+/=-]{16,256})$/.exec(authorization ?? '')?.[1];
    if (!presented) return false;
    const expected = await this.expectedHash();
    if (!expected) return false;
    const actual = createHash('sha256').update(presented, 'utf8').digest();
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private async expectedHash(): Promise<Buffer | null> {
    try {
      const info = await stat(this.file);
      if (this.cache && this.cache.mtimeMs === info.mtimeMs) return this.cache.hash;
      const hex = (await readFile(this.file, 'utf8')).trim().toLowerCase();
      const hash = /^[0-9a-f]{64}$/.test(hex) ? Buffer.from(hex, 'hex') : null;
      this.cache = { mtimeMs: info.mtimeMs, hash };
      return hash;
    } catch {
      // No file is no credential: every call is refused, nothing runs.
      this.cache = null;
      return null;
    }
  }
}
