import { getTranslations } from 'next-intl/server';

import { HeartbeatPanel } from '../../../components/features/background/HeartbeatStatus.js';
import { SystemTasksList } from '../../../components/features/background/SystemTasksList.js';
import {
  getHeartbeatStatusAction,
  getStaffAction,
  listSystemTasksAction,
} from '../../../lib/background-actions.js';

// play-vivo Phase 1 (CAP-pv-heartbeat) — "Background work › Heartbeat".
// The first read of state and staff happens on the server so the screen opens
// already showing beating, late or stopped instead of a skeleton; from then
// on `HeartbeatPanel` re-reads every 10 s through the same Server Actions.
// The actions check the owner session and redirect to /login without one.
// Below the panel, the Play's own tasks (CAP-pv-system-tasks, AC-pv-17).

export const dynamic = 'force-dynamic';

export default async function HeartbeatPage() {
  const [t, status, staff, tasks] = await Promise.all([
    getTranslations('background.heartbeat'),
    getHeartbeatStatusAction(),
    getStaffAction(),
    listSystemTasksAction(),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>
      <HeartbeatPanel
        initialStatus={status.ok ? status.data : undefined}
        initialStaff={staff.ok ? staff.data : undefined}
        initialError={status.ok ? undefined : status.errorMessage}
      />
      <SystemTasksList
        initialTasks={tasks.ok ? tasks.data : undefined}
        initialError={tasks.ok ? undefined : tasks.errorMessage}
      />
    </div>
  );
}
