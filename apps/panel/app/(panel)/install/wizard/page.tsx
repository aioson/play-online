import { redirect } from 'next/navigation';

import { getWizardSession } from '../../../../lib/wizard-actions.js';
import { InstallWizardFlow } from '../../../../components/features/wizard/InstallWizardFlow.js';
import type { WizardStepId } from '../../../../components/features/wizard/WizardStepper.js';

// Refoundation Phase 1 (AC-refound-02) — os steps do wizard do Catálogo.
// Sessões já em execução (installing) ou terminais saem daqui: a instalação
// é acompanhada em /install/stream e o resultado vive em /apps.
//
// banco-do-app (CAP-bda-wizard-step): `database` é um step de formulário, e o
// plano que a sessão guardou chega ao fluxo — é ele que mantém o step e a linha
// da Revisão depois de um reload.

export const dynamic = 'force-dynamic';

const FORM_STEPS = new Set<string>(['url', 'envs', 'database', 'auth', 'review']);

export default async function InstallWizardPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const { sessionId } = await searchParams;
  if (!sessionId) redirect('/install');

  const session = await getWizardSession(sessionId);
  if (!session.ok) redirect('/install');

  const { step, appSlug, manifestVersion, requiresAuthEmbedded, hostname, databasePlan, databaseEngine, databaseHost, redisPlan, redisHost } =
    session.data;

  if (step === 'installing') redirect(`/install/stream?sessionId=${sessionId}`);
  if (!FORM_STEPS.has(step)) redirect('/apps');

  return (
    <InstallWizardFlow
      sessionId={sessionId}
      appSlug={appSlug}
      version={manifestVersion}
      initialStep={step as WizardStepId}
      requiresAuthEmbedded={requiresAuthEmbedded}
      initialHostname={hostname}
      initialDatabasePlan={databasePlan ?? null}
      initialDatabaseEngine={databaseEngine ?? null}
      initialDatabaseHost={databaseHost ?? null}
      initialRedisPlan={redisPlan ?? null}
      initialRedisHost={redisHost ?? null}
    />
  );
}
