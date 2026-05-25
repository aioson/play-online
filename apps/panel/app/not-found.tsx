import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '../components/ui/button.js';

export default async function NotFound() {
  const t = await getTranslations('errors.notFound');

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('body')}</p>
        <Link href="/apps">
          <Button variant="outline">{t('backToApps')}</Button>
        </Link>
      </div>
    </main>
  );
}
