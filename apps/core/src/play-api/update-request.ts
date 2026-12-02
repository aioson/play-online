import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ReleaseManifestReader } from '../maintenance/release-manifest.js';
import { OperationBusyError, type OperationStore } from '../operations/operation-store.js';
import { PlayChannelRefusal } from '../play-channel/publish.js';

// play-desktop-vps-bridge (CAP-pdvb-self-update, AC-pdvb-27, AC-pdvb-28) —
// `POST /update {version}`. The core cannot swap itself, so it only asks: it
// opens the operation (owned by the host, so a restart of the core never
// closes it), takes the VPS lock, and writes the request the host's
// `aioson-play-online-update.path` unit waits for. The host's updater fetches
// the manifest again, checks the installer's sha256, runs it in update mode
// and writes the operation's steps as it goes; `GET /operations/{id}` reads
// them straight from the file while the core is being replaced.

export const UPDATE_STEPS = [
  { id: 'download', name: 'Baixando a versão nova' },
  { id: 'backup', name: 'Copiando os bancos do painel' },
  { id: 'migrate', name: 'Atualizando o banco' },
  { id: 'swap', name: 'Trocando o Play Online' },
  { id: 'verify', name: 'Conferindo' },
];

export const UPDATE_REQUEST_FILE = 'update/request.json';

export interface UpdateRequestDeps {
  operations: OperationStore;
  releases: Pick<ReleaseManifestReader, 'updateFor'>;
  stateDir: string;
  currentVersion: () => string;
  manifestUrl?: string;
  now?: () => Date;
}

export async function requestUpdate(deps: UpdateRequestDeps, version: string): Promise<{ operation_id: string }> {
  const current = deps.currentVersion();
  const offered = await deps.releases.updateFor(current);
  if (!offered || offered.version !== version) {
    throw new PlayChannelRefusal('unknown', `no update to ${version} is offered for ${current} (the manifest offers ${offered?.version ?? 'none'})`, 409);
  }
  let op;
  try {
    op = await deps.operations.begin({ kind: 'update', owner: 'host', steps: UPDATE_STEPS });
  } catch (err) {
    if (err instanceof OperationBusyError) throw new PlayChannelRefusal('operation_busy', err.message);
    throw err;
  }
  const dir = join(deps.stateDir, 'update');
  const body = JSON.stringify({
    schema: 1,
    operation_id: op.id,
    version,
    from_version: current,
    ...(deps.manifestUrl ? { manifest_url: deps.manifestUrl } : {}),
    requested_at: (deps.now?.() ?? new Date()).toISOString(),
  });
  // Renamed into place: the path unit fires on a whole file only.
  const temp = join(dir, `.request.${op.id}.tmp`);
  try {
    await mkdir(dir, { recursive: true, mode: 0o750 });
    await writeFile(temp, `${body}\n`, { mode: 0o640 });
    await rename(temp, join(deps.stateDir, UPDATE_REQUEST_FILE));
  } catch (err) {
    await rm(temp, { force: true }).catch(() => undefined);
    await deps.operations.fail(op.id, 'unknown', 'could not queue the update on the host', {
      rolled_back: true,
      version: current,
    });
    throw err;
  }
  return { operation_id: op.id };
}
