'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { InstallTerminal } from '../../../../components/features/wizard/InstallTerminal.js';
import { ErrorRecoveryCard } from '../../../../components/features/wizard/ErrorRecoveryCard.js';
import { useInstallRecovery } from '../../../../components/features/wizard/useInstallRecovery.js';

export default function InstallStreamPage() {
  const t = useTranslations('wizard.stream');
  const params = useSearchParams();
  const sessionId = params.get('sessionId') ?? '';
  const recovery = useInstallRecovery(sessionId);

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
          onClick={recovery.cancel}
          disabled={recovery.cancelling}
          className="rounded border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/5 disabled:opacity-50"
        >
          {recovery.cancelling ? t('cancelling') : t('cancel')}
        </button>
      </div>

      <InstallTerminal
        sessionId={sessionId}
        attempt={recovery.streamAttempt}
        onComplete={recovery.onComplete}
        onError={recovery.onError}
      />

      {recovery.failure && (
        <ErrorRecoveryCard
          errorStep={recovery.failure.step}
          errorMessage={recovery.failure.message}
          retryCount={recovery.retryCount}
          maxRetries={3}
          onRetry={recovery.retry}
          onRollback={recovery.cancel}
        />
      )}
    </div>
  );
}
