import net from 'node:net';

// Best-effort probe that the given port is free on 127.0.0.1.
// Mirrors the bind-check used by the Rust port_allocator on desktop:
// the allocator persists the port only if a TCP listener can claim it.
//
// Returns true if bind succeeds and the socket is released cleanly.
// Returns false on EADDRINUSE, EACCES, or any other listen error.
// Never throws.
export function isPortFree(
  port: number,
  options: { host?: string; timeoutMs?: number } = {},
): Promise<boolean> {
  const host = options.host ?? '127.0.0.1';
  const timeoutMs = options.timeoutMs ?? 1000;

  return new Promise((resolve) => {
    const server = net.createServer();
    let settled = false;

    const done = (free: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.removeAllListeners();
      server.close(() => resolve(free));
    };

    const timer = setTimeout(() => done(false), timeoutMs);

    server.once('error', () => done(false));
    server.once('listening', () => done(true));

    try {
      server.listen({ host, port, exclusive: true });
    } catch {
      done(false);
    }
  });
}
