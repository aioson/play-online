// BG Probe worker — the declared `probe-worker` of play-vivo Phase 4.
//
// PM2 runs it as `bg-probe.worker.probe-worker`, without a PORT: it opens no
// socket. It stays up writing one line every BG_PROBE_WORKER_TICK_MS so the
// Workers tab and its logs show it alive (the queue consumption arrives with
// Phase 5).
//
// Crash-loop switch: while a file named `crash` exists in the data directory
// (`BG_PROBE_DATA_DIR`, default `data/` next to this file) the worker dies one
// second after starting. PM2 restarts it, and the fifth exit in 60 s makes
// the Play stop it as "parado por crash-loop" (AC-pv-38). Remove the file
// before "Religar".

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

try {
  process.loadEnvFile(resolve(import.meta.dirname, '.env'));
} catch {
  /* Without an .env file, keep using the environment injected by PM2. */
}

const DATA_DIR = resolve(process.env.BG_PROBE_DATA_DIR ?? resolve(import.meta.dirname, 'data'));
const CRASH_FILE = resolve(DATA_DIR, 'crash');
const TICK_MS = Number(process.env.BG_PROBE_WORKER_TICK_MS ?? 10_000);

if (process.env.PORT) {
  console.error(`[probe-worker] unexpected PORT=${process.env.PORT}: a worker must not get a port`);
}

if (existsSync(CRASH_FILE)) {
  console.error(`[probe-worker] ${CRASH_FILE} present — exiting with code 1`);
  setTimeout(() => process.exit(1), 1_000);
} else {
  console.log(`[probe-worker] started pid=${process.pid} data=${DATA_DIR}`);
  let ticks = 0;
  const timer = setInterval(() => {
    ticks += 1;
    console.log(`[probe-worker] alive tick=${ticks} at=${new Date().toISOString()}`);
    if (existsSync(CRASH_FILE)) {
      console.error(`[probe-worker] ${CRASH_FILE} appeared — exiting with code 1`);
      process.exit(1);
    }
  }, TICK_MS);
  const stop = (signal) => {
    console.log(`[probe-worker] ${signal} — stopping`);
    clearInterval(timer);
    process.exit(0);
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
}
