'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { advanceWizardStep, cancelWizardSession, releaseInstallSession } from '../../../lib/wizard-actions.js';

export interface InstallFailure {
  step: string;
  message: string;
}

/**
 * banco-do-app (AC-bda-07) — "Retry" on the recovery card. The core closes the
 * log stream when an attempt fails; only once it has started the new attempt
 * does the stream reopen (after the last line shown), so the page ends like
 * any install — success and /apps, or the new failure. A retry the core
 * refused brings the card back.
 */
export async function retryInstall(input: {
  failure: InstallFailure;
  advance: () => Promise<{ ok: boolean; errorMessage?: string }>;
  showFailure: (failure: InstallFailure | null) => void;
  reopenStream: () => void;
}): Promise<void> {
  input.showFailure(null);
  const result = await input.advance();
  if (!result.ok) {
    input.showFailure({ step: input.failure.step, message: result.errorMessage ?? input.failure.message });
    return;
  }
  input.reopenStream();
}

/**
 * The install stream page's state: the failure the recovery card shows, its
 * ways out — "Retry", "Rollback", cancel — and the stream attempt the
 * terminal follows.
 */
export function useInstallRecovery(sessionId: string) {
  const router = useRouter();
  const [failure, setFailure] = useState<InstallFailure | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [streamAttempt, setStreamAttempt] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  const onComplete = useCallback(
    (finalStep: string) => {
      if (finalStep === 'done') {
        // Solta o ponteiro antes de sair: uma sessão concluída que continuasse
        // no cookie faria Catálogo e Repositório despacharem de volta para cá.
        void releaseInstallSession();
        setTimeout(() => router.push('/apps'), 3000);
      }
    },
    [router],
  );

  const onError = useCallback((step: string, message: string) => {
    setFailure({ step, message });
  }, []);

  const retry = async () => {
    if (!sessionId || !failure) return;
    setRetryCount((c) => c + 1);
    await retryInstall({
      failure,
      advance: () => advanceWizardStep(sessionId, 'retry'),
      showFailure: setFailure,
      reopenStream: () => setStreamAttempt((a) => a + 1),
    });
  };

  const cancel = async () => {
    if (!sessionId || cancelling) return;
    setCancelling(true);
    await cancelWizardSession(sessionId);
    router.push('/apps');
  };

  return { failure, retryCount, streamAttempt, cancelling, onComplete, onError, retry, cancel };
}
