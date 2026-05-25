'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '../components/ui/button.js';

// Phase 3 (panel-ui-core, slice 27) — global error boundary.
// Generic mensagem (sem stack trace expose). Recovery: reset button →
// re-render same route. Heavy errors levam o operator pra `/login` via
// redirect manual no botão (Phase 3 slice 30 wires).
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('errors');

  useEffect(() => {
    // Surface to operator via browser console; production app log goes to
    // pino via the internal API. Server-side errors are caught by Next's
    // built-in handler before reaching here.
    // eslint-disable-next-line no-console
    console.error('[panel] uncaught error', { digest: error.digest, message: error.message });
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-semibold">{t('generic')}</h1>
        <Button onClick={() => reset()}>Reload</Button>
      </div>
    </main>
  );
}
