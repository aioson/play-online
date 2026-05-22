// Crash-loop policy (BR-RC-05): 5 restarts within a rolling 60s window for
// a single app slug marks it as crash_loop. The PM2 wrapper consumes the
// signal to stop further restart attempts and the audit logger (slice 5)
// will persist the transition.
//
// Pure logic — clock is injected so tests are deterministic.

export interface RestartOutcome {
  /** True only on the transition into crash_loop (debounced). */
  crashLoop: boolean;
  /** Count of restarts within the rolling window after this record. */
  restartCount60s: number;
}

export interface CrashPolicyOptions {
  windowMs?: number;
  threshold?: number;
  now?: () => number;
}

export class CrashPolicy {
  private readonly windowMs: number;
  private readonly threshold: number;
  private readonly now: () => number;
  private readonly history = new Map<string, number[]>();
  private readonly tripped = new Set<string>();

  constructor(opts: CrashPolicyOptions = {}) {
    this.windowMs = opts.windowMs ?? 60_000;
    this.threshold = opts.threshold ?? 5;
    this.now = opts.now ?? Date.now;
  }

  recordRestart(slug: string): RestartOutcome {
    const at = this.now();
    const cutoff = at - this.windowMs;
    const entries = (this.history.get(slug) ?? []).filter((t) => t >= cutoff);
    entries.push(at);
    this.history.set(slug, entries);

    const restartCount60s = entries.length;
    let crashLoop = false;
    if (restartCount60s >= this.threshold && !this.tripped.has(slug)) {
      this.tripped.add(slug);
      crashLoop = true;
    }
    return { crashLoop, restartCount60s };
  }

  isInCrashLoop(slug: string): boolean {
    return this.tripped.has(slug);
  }

  reset(slug: string): void {
    this.history.delete(slug);
    this.tripped.delete(slug);
  }
}
