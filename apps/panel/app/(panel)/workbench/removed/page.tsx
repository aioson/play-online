import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RemovedCopiesList } from '../../../../components/features/workbench/RemovedCopiesList.js';
import { listRemovedCopies } from '../../../../lib/app-container-db-actions.js';

export const dynamic = 'force-dynamic';
export default async function RemovedCopiesPage() {
  if (process.env.AIOSON_RUNTIME_ENGINE !== 'docker') notFound();
  const t = await getTranslations('workbench.removedCopies');
  const view = await listRemovedCopies();
  return <main className="space-y-5 p-6"><h1 className="text-xl font-semibold">{t('title')}</h1>
    {view ? <RemovedCopiesList {...view} /> : <p role="alert">{t('failed')}</p>}</main>;
}
