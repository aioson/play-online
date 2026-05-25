import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthForm } from '../../components/features/AuthForm.js';
import { loginAction } from '../../lib/auth-actions.js';
import { prisma } from '../../lib/db.js';
import { PrismaInstallationStore } from '../../lib/installation-store.js';
import { isSafeNextPath } from '../../lib/url-safety.js';

// Phase 3 (panel-ui-core, slice 30) — Login page.
// AC-PUC-04: form coleta email+password; submit chama aioson.com via
// loginAction → cria OwnerSession + cookie; redirect /apps (ou ?next).
// Sem Installation → operator vai pra /firstrun (FirstRun flow).
// ?next=<path> param preservation pra transparent re-login (BR-PUC-04).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; claimed?: string }>;
}) {
  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) redirect('/firstrun');

  const params = await searchParams;
  const next = isSafeNextPath(params.next) ? params.next : undefined;
  const claimedBanner = params.claimed === '1';

  const t = await getTranslations('auth.login');

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-6">
        <header className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
        </header>
        {claimedBanner && (
          <p
            className="rounded border border-warning/40 bg-warning/10 p-3 text-sm text-fg"
            role="status"
          >
            This Play Online has just been claimed. Log in with the owner
            account.
          </p>
        )}
        <AuthForm action={loginAction} submitLabel={t('submit')} nextPath={next} />
      </div>
    </main>
  );
}
