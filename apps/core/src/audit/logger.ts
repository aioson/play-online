import type { AuditEvent } from './types.js';

// Persistence adapter — narrow on purpose so the logger is unit-testable and
// retention can run against the same store without coupling to Prisma.
export interface AuditAdapter {
  write(event: AuditEvent): Promise<void>;
  /** Returns the number of rows deleted. */
  deleteOlderThan(cutoff: Date): Promise<number>;
}

export interface AuditLoggerOptions {
  adapter: AuditAdapter;
  /** Custom error sink. Default: write to process.stderr. */
  onError?: (err: unknown, event: AuditEvent) => void;
}

// Spec invariant: "audit log fail silently se DB cair (não bloqueia operação
// principal)". `log()` is fire-and-forget — never throws, never awaits the
// caller. Callers that need confirmation (retention, tests) use `logAwait()`.
export class AuditLogger {
  private readonly adapter: AuditAdapter;
  private readonly onError: (err: unknown, event: AuditEvent) => void;
  /** Tracks in-flight writes — exposed via flush() for graceful shutdown. */
  private readonly inflight = new Set<Promise<void>>();

  constructor(opts: AuditLoggerOptions) {
    this.adapter = opts.adapter;
    this.onError = opts.onError ?? defaultErrorSink;
  }

  log(event: AuditEvent): void {
    const promise = this.adapter.write(event).catch((err) => {
      try {
        this.onError(err, event);
      } catch {
        // Sink itself blew up — last resort: write raw to stderr.
        try {
          process.stderr.write(`[audit] sink failure (original error suppressed)\n`);
        } catch {
          /* ignore */
        }
      }
    });
    this.inflight.add(promise);
    void promise.finally(() => this.inflight.delete(promise));
  }

  async logAwait(event: AuditEvent): Promise<void> {
    await this.adapter.write(event);
  }

  /** Resolves once every fire-and-forget write started so far has settled. */
  async flush(): Promise<void> {
    while (this.inflight.size > 0) {
      await Promise.all(this.inflight);
    }
  }
}

function defaultErrorSink(err: unknown, event: AuditEvent): void {
  const summary = `[audit] failed slug=${event.appSlug} action=${event.action} result=${event.result}: ${describe(err)}`;
  try {
    process.stderr.write(`${summary}\n`);
  } catch {
    /* ignore */
  }
}

function describe(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
