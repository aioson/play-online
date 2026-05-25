import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getSession } from '../../../lib/session.js';

export default async function InstallIndexPage() {
  const session = await getSession();

  if (session.installSessionId) {
    redirect(`/install/stream?sessionId=${session.installSessionId}`);
  }

  const t = await getTranslations('wizard');

  return (
    <div className="space-y-4 text-center">
      <h1 className="text-xl font-semibold">{t('title')}</h1>
      <p className="text-sm text-muted">{t('subtitle')}</p>
      <a
        href="https://aioson.com/marketplace"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:opacity-90"
      >
        {t('browseCta')}
      </a>
    </div>
  );
}
