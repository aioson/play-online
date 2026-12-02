import { rm, writeFile } from 'node:fs/promises';

import { loadCliConfig } from '../cli/config.js';
import { HttpPlayCoreClient } from './core-client.js';
import { DEFAULT_CREDENTIAL_HASH_FILE, PlayCredentialVerifier } from './credential.js';
import { buildPlayApi, PLAY_API_HOST, PLAY_API_PORT } from './server.js';

// Entry of the Play API container (`docker/vps/Dockerfile`, target core, with
// this file as the command). It shares the installation's `.env` with the core
// for the shared secret and the core port, and reads the credential hash from
// the root file the installer mounts read-only.

async function main(): Promise<void> {
  const readyFile = process.env.PLAY_API_READY_FILE;
  if (readyFile) await rm(readyFile, { force: true });
  const config = loadCliConfig({ root: process.env.AIOSON_PLAY_ONLINE_ROOT });
  const port = Number(process.env.PLAY_API_PORT ?? '') || PLAY_API_PORT;
  const api = await buildPlayApi({
    core: new HttpPlayCoreClient({
      baseUrl: `http://127.0.0.1:${config.internalApiPort}`,
      sharedSecret: config.internalApiSecret,
    }),
    credential: new PlayCredentialVerifier(process.env.PLAY_API_CREDENTIAL_FILE ?? DEFAULT_CREDENTIAL_HASH_FILE),
    secrets: [config.internalApiSecret],
    stateDir: process.env.AIOSON_PLAY_STATE_DIR ?? '/var/lib/aioson-play-online',
  });
  const listen = { host: PLAY_API_HOST, port, reusePort: process.platform === 'linux' };
  await api.listen(listen);
  // The host checks this inside the candidate container. A request to the
  // shared port alone could have been answered by the outgoing container.
  if (readyFile) await writeFile(readyFile, '');

  const close = async () => {
    await api.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void close());
  process.once('SIGTERM', () => void close());
}

main().catch((err) => {
  console.error('[play-api] fatal:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
