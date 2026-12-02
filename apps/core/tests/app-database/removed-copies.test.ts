import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it, vi } from 'vitest';
import { RemovedCopies } from '../../src/app-database/removed-copies.js';
import { DownloadGrants } from '../../src/dumps/download-grants.js';

it('AC-vad-17 AC-vad-18 AC-vad-33 retains historical layouts after eight days and enforces file, owner and name checks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'removed-copies-'));
  const log = vi.fn();
  const grants = new DownloadGrants({ log });
  const service = new RemovedCopies(dir, grants, { log });
  try {
    const iso = '2025-01-03T10:12:00.000Z', legacy = 'old-shop-2024-01-01T00-00-00-000Z', id = 'shop-Ab12Cd';
    for (const folder of [legacy, id]) await mkdir(join(dir, folder));
    await writeFile(join(dir, legacy, 'old_shop.sql'), 'old');
    await utimes(join(dir, legacy, 'old_shop.sql'), new Date(iso), new Date(iso));
    for (const name of ['database.sql', 'redis.rdb', 'sqlite.tar', 'private.txt', 'not-in-receipt.sql']) await writeFile(join(dir, id, name), 'new');
    await writeFile(join(dir, id, 'copy.json'), JSON.stringify({ slug: 'shop', label: 'My shop', createdAt: iso, files: ['database.sql','redis.rdb','sqlite.tar'] }));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.parse(iso) + 8 * 86400000));
    const rows = await service.list();
    expect(rows).toHaveLength(2);
    expect(rows.find(r => r.id === legacy)).toMatchObject({ slug: 'old-shop', createdAt: iso, bytes: 3 });
    expect(rows.find(r => r.id === id)).toMatchObject({ label: 'My shop', bytes: 9 });
    const link = await service.link(id, 'redis.rdb', 'coadmin');
    expect(link?.token).toMatch(/^[a-f0-9]{64}$/);
    expect(await service.link(id, 'not-in-receipt.sql', 'coadmin')).toBeNull();
    expect(await service.link(id, 'private.txt', 'coadmin')).toBeNull();
    expect(await service.link(id, '../old_shop.sql', 'coadmin')).toBeNull();
    expect(await service.delete(id, 'My shop', 'coadmin', false)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await service.delete(id, 'shop', 'owner', true)).toMatchObject({ ok: false, reason: 'name_mismatch' });
    expect(await service.delete(id, 'My shop', 'owner', true)).toEqual({ ok: true });
    expect(await service.list()).toHaveLength(1);
    expect(await grants.download(link!.token)).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ action: 'db_removed_copy_delete', actorUserId: 'owner', result: 'success' }));
  } finally { vi.useRealTimers(); await rm(dir, { recursive: true, force: true }); }
});
