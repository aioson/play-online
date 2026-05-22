import net from 'node:net';

// Active probe: open a TCP connection to 127.0.0.1:port and resolve true the
// first time a server accepts it. Complements port-allocator/bind-check
// (which probes "is this port free"); this one probes "is something
// already accepting".
//
// Used by Pm2AppWrapper.start() to satisfy AC-RC-04 (health within 30s).

export interface WaitUntilReadyOptions {
  host?: string;
  timeoutMs?: number;
  /** Delay between connection attempts, in ms. */
  intervalMs?: number;
  /** Per-attempt connection timeout, in ms. */
  connectTimeoutMs?: number;
}

export async function waitUntilReady(
  port: number,
  opts: WaitUntilReadyOptions = {},
): Promise<boolean> {
  const host = opts.host ?? '127.0.0.1';
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const intervalMs = opts.intervalMs ?? 200;
  const connectTimeoutMs = opts.connectTimeoutMs ?? 1_000;

  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (await tryConnect(host, port, connectTimeoutMs)) {
      return true;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
  }
  return false;
}

function tryConnect(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));

    try {
      socket.connect(port, host);
    } catch {
      done(false);
    }
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
