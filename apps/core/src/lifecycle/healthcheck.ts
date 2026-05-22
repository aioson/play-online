import http from 'node:http';

// HTTP healthcheck used by install orchestrator step 11. Polls
// http://127.0.0.1:<port>/api/health (path configurable) until a 2xx
// response or the timeout expires.
//
// Pairs with pm2-wrapper/tcp-ready.ts: tcp-ready proves "something is
// accepting"; this confirms "the app responds healthily".

export interface HealthcheckOptions {
  host?: string;
  path?: string;
  timeoutMs?: number;
  intervalMs?: number;
  perAttemptTimeoutMs?: number;
}

export interface HealthcheckResult {
  healthy: boolean;
  lastStatus?: number;
  lastError?: string;
  attempts: number;
  elapsedMs: number;
}

export async function probeHealth(
  port: number,
  opts: HealthcheckOptions = {},
): Promise<HealthcheckResult> {
  const host = opts.host ?? '127.0.0.1';
  const path = opts.path ?? '/api/health';
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const intervalMs = opts.intervalMs ?? 500;
  const perAttemptTimeoutMs = opts.perAttemptTimeoutMs ?? 2_000;

  const start = Date.now();
  const deadline = start + timeoutMs;
  let attempts = 0;
  let lastStatus: number | undefined;
  let lastError: string | undefined;

  while (Date.now() < deadline) {
    attempts++;
    const outcome = await tryOnce(host, port, path, perAttemptTimeoutMs);
    if (outcome.kind === 'status') {
      lastStatus = outcome.status;
      if (outcome.status >= 200 && outcome.status < 300) {
        return { healthy: true, lastStatus, attempts, elapsedMs: Date.now() - start };
      }
    } else {
      lastError = outcome.error;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
  }

  return {
    healthy: false,
    lastStatus,
    lastError,
    attempts,
    elapsedMs: Date.now() - start,
  };
}

type Outcome = { kind: 'status'; status: number } | { kind: 'error'; error: string };

function tryOnce(host: string, port: number, path: string, timeoutMs: number): Promise<Outcome> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (out: Outcome) => {
      if (settled) return;
      settled = true;
      resolve(out);
    };

    const req = http.request(
      { host, port, path, method: 'GET', timeout: timeoutMs },
      (res) => {
        const status = res.statusCode ?? 0;
        // Drain so the socket releases.
        res.resume();
        done({ kind: 'status', status });
      },
    );
    req.once('error', (err) => done({ kind: 'error', error: err.message }));
    req.once('timeout', () => {
      req.destroy();
      done({ kind: 'error', error: 'timeout' });
    });
    req.end();
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
