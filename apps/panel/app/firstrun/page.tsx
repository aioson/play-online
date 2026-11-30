import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthForm } from '../../components/features/AuthForm.js';
import { firstRunAction } from '../../lib/auth-actions.js';
import { prisma } from '../../lib/db.js';
import { firstRunEnabled } from '../../lib/first-run-gate.js';
import { PrismaInstallationStore } from '../../lib/installation-store.js';

// Phase 3 (panel-ui-core, slice 30) — FirstRun page.
// AC-PUC-02: form coleta email+password; submit chama aioson.com via
// firstRunAction → cria Installation + OwnerSession + cookie; redirect /apps.
// Já claimed → redirect /login (operator entra via login flow normal).
export default async function FirstRunPage() {
  // RULE-pdvb-19: an install bound by a delivery code never has a first run.
  if (!firstRunEnabled()) notFound();
  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (installation) redirect('/login?claimed=1');

  const t = await getTranslations('auth.firstRun');
  const tSubmit = await getTranslations('auth.login');

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-6">
        <header className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle')}</p>
        </header>
        <AuthForm action={firstRunAction} submitLabel={tSubmit('submit')} />
      </div>
    </main>
  );
}
