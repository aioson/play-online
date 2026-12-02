import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

import type { AuditLogger } from '../audit/logger.js';
import { DOWNLOAD_WINDOW_MS } from './dump-service.js';

export interface CopyFile { file: string; path: string }
interface Grant extends CopyFile { slug: string; actor: string; source: 'panel' | 'tunnel'; until: number }

export class DownloadGrants {
  private readonly grants = new Map<string, Grant>();

  constructor(private readonly audit: Pick<AuditLogger, 'log'>, private readonly now = Date.now) {}

  issue(file: CopyFile, slug: string, actor: string, source: Grant['source'] = 'panel') {
    const now = this.now();
    for (const [key, grant] of this.grants) if (grant.until <= now) this.grants.delete(key);
    const token = randomBytes(32).toString('hex');
    const until = now + DOWNLOAD_WINDOW_MS;
    this.grants.set(token, { ...file, slug, actor, source, until });
    return { token, expiresAt: new Date(until).toISOString() };
  }

  async download(token: string, downloader?: string) {
    const grant = this.grants.get(token);
    if (!grant || grant.until <= this.now()) {
      this.grants.delete(token);
      return null;
    }
    const file = await open(grant.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)).catch(() => null);
    if (!file) return null;
    try {
      if (!(await file.stat()).isFile()) { await file.close(); return null; }
      this.audit.log({ appSlug: grant.slug, actorUserId: downloader ?? grant.actor, action: 'db_copy_download', result: 'success',
        metadata: { source: grant.source, file: grant.file } });
      return { stream: file.createReadStream(), file: grant.file };
    } catch (error) {
      await file.close();
      throw error;
    }
  }
}
