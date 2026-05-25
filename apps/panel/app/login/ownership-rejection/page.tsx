import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '../../../components/ui/button.js';

// Phase 3 (panel-ui-core, slice 30) — OwnershipRejection page.
// AC-PUC-03: layout espelho do Play desktop. Mostra mensagem clara que
// outro owner já reivindicou este Play Online; CTA pra voltar ao login
// (operator pode tentar com o owner correto) ou contato out-of-band.
export default async function OwnershipRejectionPage() {
  const t = await getTranslations('auth.ownershipRejection');
  const tCommon = await getTranslations('common');

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-md space-y-6 text-center">
        <header className="space-y-3">
          <h1 className="text-2xl font-semibold text-danger">{t('title')}</h1>
          <p className="text-sm text-muted">{t('body')}</p>
        </header>
        <Link href="/login">
          <Button variant="outline">{tCommon('back')}</Button>
        </Link>
      </div>
    </main>
  );
}
