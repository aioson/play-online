import { lstat, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditLogger } from '../audit/logger.js';
import type { DownloadGrants } from '../dumps/download-grants.js';

const folderId = /^([a-z][a-z0-9-]{0,63})-(?:[A-Za-z0-9]{6}|\d{4}-\d{2}-\d{2}T[\d:.Z-]{8,24})$/;
const allowedFile = /^(?:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}\.sql|redis\.rdb|sqlite\.tar)$/;
export interface RemovedCopy {
  id: string; slug: string; label: string; createdAt: string; bytes: number;
  files: Array<{ name: string; bytes: number }>;
}

export class RemovedCopies {
  constructor(private readonly root: string, private readonly grants: DownloadGrants, private readonly audit: Pick<AuditLogger, 'log'>) {}

  private async entry(id: string): Promise<RemovedCopy | null> {
    const slug = folderId.exec(id)?.[1];
    if (!slug) return null;
    const folder = join(this.root, id);
    if (!(await lstat(folder).catch(() => null))?.isDirectory()) return null;
    const items = await readdir(folder, { withFileTypes: true });
    let label = slug;
    let recordedAt: string | undefined;
    let recordedFiles: Set<string> | undefined;
    if (items.some(item => item.isFile() && item.name === 'copy.json')) {
      const meta = JSON.parse(await readFile(join(folder, 'copy.json'), 'utf8'));
      if (meta?.slug !== slug || !Array.isArray(meta.files)) return null;
      recordedFiles = new Set(meta.files);
      if (typeof meta.label === 'string' && meta.label) label = meta.label;
      if (typeof meta.createdAt === 'string' && Number.isFinite(Date.parse(meta.createdAt))) recordedAt = new Date(meta.createdAt).toISOString();
    }
    const files = [];
    let lastWrite = 0;
    for (const item of items) {
      if (!item.isFile() || !allowedFile.test(item.name) || (recordedFiles && !recordedFiles.has(item.name))) continue;
      const st = await lstat(join(folder, item.name)).catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') return null;
        throw err;
      });
      if (!st?.isFile()) continue;
      files.push({ name: item.name, bytes: st.size });
      lastWrite = Math.max(lastWrite, st.mtimeMs);
    }
    if (!files.length) return null;
    const createdAt = recordedAt ?? new Date(lastWrite).toISOString();
    files.sort((a,b) => a.name.localeCompare(b.name));
    return { id, slug, label, createdAt, files, bytes: files.reduce((n, file) => n + file.bytes, 0) };
  }

  async list(): Promise<RemovedCopy[]> {
    const folders = await readdir(this.root, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    const result: RemovedCopy[] = [];
    for (const folder of folders) {
      if (!folder.isDirectory()) continue;
      const entry = await this.entry(folder.name).catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT' || err instanceof SyntaxError) return null;
        throw err;
      });
      if (entry) result.push(entry);
    }
    return result.sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  }

  async link(id: string, name: string, actor: string, source: 'panel' | 'tunnel' = 'panel') {
    const copy = await this.entry(id);
    if (!copy?.files.some(f => f.name === name)) return null;
    return this.grants.issue({ path: join(this.root, id, name), file: name }, copy.slug, actor, source);
  }

  async delete(id: string, typedName: string, actor: string, isOwner: boolean) {
    const copy = await this.entry(id);
    if (!copy) return { ok: false as const, reason: 'backup_not_found' as const };
    const reason = !isOwner ? 'forbidden' : typedName !== copy.label ? 'name_mismatch' : null;
    if (!reason) await rm(join(this.root, id), { recursive: true });
    this.audit.log({ appSlug: copy.slug, actorUserId: actor, action: 'db_removed_copy_delete', result: reason ? 'fail' : 'success',
      metadata: { source: 'panel', copy: id } });
    return reason ? { ok: false as const, reason } : { ok: true as const };
  }
}
