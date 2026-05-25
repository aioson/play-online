import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { downloadTarball } from '../../src/install-wizard/marketplace-client.js';

describe('downloadTarball', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'mkt-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function fakeBody(content: Buffer): ReadableStream<Uint8Array> {
    return new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(content));
        controller.close();
      },
    });
  }

  function sha256(buf: Buffer): string {
    return createHash('sha256').update(buf).digest('hex');
  }

  it('downloads and writes tarball to target dir', async () => {
    const payload = Buffer.from('fake-tarball-content');
    const checksum = sha256(payload);

    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      fetch: async () => new Response(fakeBody(payload), {
        status: 200,
        headers: { 'x-checksum-sha256': checksum, 'content-length': String(payload.length) },
      }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tarballPath).toBe(join(tempDir, 'demo-1.0.0.tgz'));
    expect(result.checksum).toBe(checksum);
    expect(result.sizeBytes).toBe(payload.length);

    const written = await readFile(result.tarballPath);
    expect(written.toString()).toBe('fake-tarball-content');
  });

  it('returns checksum_mismatch when hash diverges', async () => {
    const payload = Buffer.from('real-content');

    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      fetch: async () => new Response(fakeBody(payload), {
        status: 200,
        headers: { 'x-checksum-sha256': 'badhash', 'content-length': String(payload.length) },
      }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('checksum_mismatch');
  });

  it('returns download_failed on non-2xx response', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      fetch: async () => new Response(null, { status: 404 }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('download_failed');
    expect(result.errorMessage).toContain('404');
  });

  it('returns download_failed on fetch exception', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      fetch: async () => { throw new Error('network unreachable'); },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('download_failed');
    expect(result.errorMessage).toContain('network unreachable');
  });

  it('returns too_large when content-length exceeds maxBytes', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      maxBytes: 10,
      fetch: async () => new Response(null, {
        status: 200,
        headers: { 'content-length': '9999' },
      }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('too_large');
  });

  it('succeeds without checksum header (no verification)', async () => {
    const payload = Buffer.from('no-checksum-content');

    const result = await downloadTarball('demo', '2.0.0', tempDir, {
      fetch: async () => new Response(fakeBody(payload), { status: 200 }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.checksum).toBe(sha256(payload));
  });
});
