// banco-do-app — what the router tests of the database step share: an
// in-memory session store, a verified build already cached in the session (the
// state `prepare` leaves after its first download) and the decrypted form.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as tar from 'tar';

import { decryptWizardFormData } from '../../src/install-wizard/install-runner.js';
import type { CreateSessionInput, InstallSessionRow, SessionStoreLike, UpdateFields } from '../../src/install-wizard/session-store.js';
import type { WizardStep } from '../../src/install-wizard/state-machine.js';

export class MemorySessionStore implements SessionStoreLike {
  readonly rows = new Map<string, InstallSessionRow>();
  private next = 1n;

  async create(input: CreateSessionInput): Promise<InstallSessionRow> {
    const id = this.next++;
    const row: InstallSessionRow = {
      id,
      sessionId: `sess-${id}`,
      appSlug: input.appSlug,
      manifestVersion: input.manifestVersion,
      step: 'url',
      hostname: null,
      dnsStatus: null,
      formDataEncrypted: null,
      formDataIv: null,
      formDataAuthTag: null,
      requiresAuthEmbedded: input.requiresAuthEmbedded,
      catalogPricing: null,
      aiPlatformState: null,
      databasePlan: null,
      databaseEngine: null,
      redisPlan: null,
      resourceEstimate: null,
      ownerUserId: input.ownerUserId,
      tarballPath: null,
      tarballChecksum: null,
      errorMessage: null,
      errorStep: null,
      appId: null,
      startedAt: new Date(),
      completedAt: null,
      updatedAt: new Date(),
    };
    this.rows.set(row.sessionId, row);
    return row;
  }

  async findBySessionId(sessionId: string) {
    const row = this.rows.get(sessionId);
    return row ? { ...row } : null;
  }

  async findActiveBySlug() {
    return null;
  }

  async updateStep(sessionId: string, step: WizardStep, extra?: Partial<UpdateFields>) {
    this.patch(sessionId, { step, ...clean(extra) });
  }

  async complete(sessionId: string, step: 'done' | 'cancelled' | 'error', extra?: Partial<UpdateFields>) {
    this.patch(sessionId, { step, completedAt: new Date(), ...clean(extra) });
  }

  /** The owner's form as the core keeps it, decrypted. */
  storedEnv(sessionId: string): Record<string, string> {
    const row = this.rows.get(sessionId)!;
    if (!row.formDataEncrypted || !row.formDataIv || !row.formDataAuthTag) return {};
    return decryptWizardFormData({
      formDataEncrypted: row.formDataEncrypted,
      formDataIv: row.formDataIv,
      formDataAuthTag: row.formDataAuthTag,
    });
  }

  private patch(sessionId: string, values: Partial<InstallSessionRow>) {
    const row = this.rows.get(sessionId);
    if (!row) throw new Error(`no session ${sessionId}`);
    Object.assign(row, values);
  }
}

function clean(extra?: Partial<UpdateFields>): Partial<InstallSessionRow> {
  return Object.fromEntries(Object.entries(extra ?? {}).filter(([, value]) => value !== undefined)) as Partial<InstallSessionRow>;
}

/** A `manifest.json` for a VPS build of `slug` 1.0.0. */
export function manifestFor(slug: string): string {
  return JSON.stringify({ slug, name: slug, version: '1.0.0', manifest_schema_version: '2.0', targets: ['vps'] });
}

/** Packs `files` (npm-pack layout) under `dir` and returns what the session keeps of it. */
export async function cachedBuild(dir: string, slug: string, files: Record<string, string>) {
  const stage = join(dir, `stage-${slug}`, 'package');
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(stage, name)), { recursive: true });
    await writeFile(join(stage, name), content, 'utf8');
  }
  const tarballPath = join(dir, 'tarballs', `${slug}-1.0.0.tgz`);
  await mkdir(dirname(tarballPath), { recursive: true });
  await tar.create({ file: tarballPath, cwd: dirname(stage), gzip: true }, ['package']);
  const tarballChecksum = createHash('sha256').update(await readFile(tarballPath)).digest('hex');
  return { tarballPath, tarballChecksum };
}

/** A session parked on Envs with a verified build of `slug` in it. */
export async function sessionAtEnvs(store: MemorySessionStore, dir: string, slug: string, files: Record<string, string>, ownerUserId = 'usr_owner') {
  const session = await store.create({ appSlug: slug, manifestVersion: '1.0.0', ownerUserId, requiresAuthEmbedded: false });
  await store.updateStep(session.sessionId, 'envs', await cachedBuild(dir, slug, { 'manifest.json': manifestFor(slug), ...files }));
  return session.sessionId;
}
