import type { JobViewModel } from '../../../lib/db-server-actions.js';
import { jobRunning } from '../services/server-labels.js';

// bancos-gerenciados (AC-bgr-26, AC-bgr-30) — where a server install the
// wizard asked for stands: the database's server and the Redis servers alike.

export type ServerInstallState =
  | { kind: 'idle' }
  | { kind: 'running'; job: JobViewModel }
  | { kind: 'failed'; job: JobViewModel }
  | { kind: 'done'; job: JobViewModel };

/** The install state a job answers: running, failed (or interrupted), or done. */
export function installStateOf(job: JobViewModel): ServerInstallState {
  if (jobRunning(job)) return { kind: 'running', job };
  return job.state === 'succeeded' ? { kind: 'done', job } : { kind: 'failed', job };
}
