'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { InstallTerminal } from '../../../../components/features/wizard/InstallTerminal.js';
import { ErrorRecoveryCard } from '../../../../components/features/wizard/ErrorRecoveryCard.js';
import {
  cancelWizardSession,
  advanceWizardStep,
  releaseInstallSession,
} from '../../../../lib/wizard-actions.js';

export default function InstallStreamPage() {
  const t = useTranslations('wizard.stream');
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get('sessionId') ?? '';

  const [errorInfo, setErrorInfo] = useState<{ step: string; message: string } | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  const handleComplete = useCallback(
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

  const handleError = useCallback((step: string, message: string) => {
    setErrorInfo({ step, message });
  }, []);

  const handleRetry = async () => {
    if (!sessionId) return;
    setErrorInfo(null);
    setRetryCount((c) => c + 1);
    await advanceWizardStep(sessionId, 'retry');
  };

  const handleRollback = async () => {
    if (!sessionId) return;
    setCancelling(true);
    await cancelWizardSession(sessionId);
    router.push('/apps');
  };

  const handleCancel = async () => {
    if (!sessionId || cancelling) return;
    setCancelling(true);
    await cancelWizardSession(sessionId);
    router.push('/apps');
  };

  if (!sessionId) {
    return <p className="text-center text-muted">{t('noSession')}</p>;
  }

  return (
    // Coluna única: log de instalação e ações de recuperação lêem melhor
    // estreitos. A largura saiu do layout compartilhado, que também cobre a
    // grade do Catálogo.
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{t('title')}</h1>
        <button
          type="button"
          onClick={handleCancel}
          disabled={cancelling}
          className="rounded border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/5 disabled:opacity-50"
        >
          {cancelling ? t('cancelling') : t('cancel')}
        </button>
      </div>

      <InstallTerminal
        sessionId={sessionId}
        onComplete={handleComplete}
        onError={handleError}
      />

      {errorInfo && (
        <ErrorRecoveryCard
          errorStep={errorInfo.step}
          errorMessage={errorInfo.message}
          retryCount={retryCount}
          maxRetries={3}
          onRetry={handleRetry}
          onRollback={handleRollback}
        />
      )}
    </div>
  );
}
