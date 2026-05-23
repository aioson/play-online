// CertJob retry backoff (BR-CP-04). Pure — no clock, no I/O.
//
// Schedule (cumulative): 1min → 5min → 30min → 1h → 6h → 24h.
// `max_attempts = 6` (see prisma schema default). After the 6th failed
// attempt the policy reports `abandon=true` and the scheduler tags the
// job `abandoned` + emits audit `cert_abandoned`.
//
// `nextDelay(attempts)` interprets `attempts` as "tentativas já feitas":
//   attempts=0 → first scheduling (1 min delay)
//   attempts=5 → last retry slot (24 h)
//   attempts>=6 → abandon
//
// Tests pin the table — never tweak the schedule without coordinating with
// QA's fallback test plan and AC-CP-04.

const SCHEDULE_MS: ReadonlyArray<number> = [
  60_000, //   1 min
  300_000, //  5 min
  1_800_000, // 30 min
  3_600_000, //  1 h
  21_600_000, //  6 h
  86_400_000, // 24 h
];

export const MAX_ATTEMPTS = SCHEDULE_MS.length;

export interface RetryDecision {
  /** Delay in ms until the next attempt. 0 when `abandon=true`. */
  delayMs: number;
  /** True when the job exhausted all attempts and should be abandoned. */
  abandon: boolean;
}

export interface RetryPolicy {
  nextDelay(attempts: number): RetryDecision;
}

export class DefaultRetryPolicy implements RetryPolicy {
  nextDelay(attempts: number): RetryDecision {
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new RangeError(`attempts must be a non-negative integer (got ${attempts})`);
    }
    if (attempts >= MAX_ATTEMPTS) {
      return { delayMs: 0, abandon: true };
    }
    // Safe: attempts < MAX_ATTEMPTS and SCHEDULE_MS.length === MAX_ATTEMPTS.
    const delayMs = SCHEDULE_MS[attempts] as number;
    return { delayMs, abandon: false };
  }
}

/** Frozen view of the canonical schedule for tests / docs. */
export const RETRY_SCHEDULE_MS: ReadonlyArray<number> = Object.freeze([...SCHEDULE_MS]);
