import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../../../lib/db.js';
import { queryCall } from '../../../../../lib/internal-api.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../../../../components/ui/card.js';
import {
  EnvFormGenerator,
  type EnvField,
} from '../../../../../components/features/EnvFormGenerator.js';

// Phase 3 (panel-ui-core, slice 34) — Edit .env page.
// AC-PUC-09: pre-filled form, secrets masked with reveal toggle, Save
// triggers pm2 restart automatically, warning banner when app is running.

interface EnvGetResponse {
  slug: string;
  status: string;
  envPath: string;
  present: boolean;
  fields: EnvField[];
}

export default async function AppEnvPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [app, t, result] = await Promise.all([
    prisma.app.findUnique({
      where: { slug },
      select: { slug: true, status: true, version: true },
    }),
    getTranslations('apps.env'),
    queryCall<EnvGetResponse>('apps.env.get', { slug }),
  ]);
  if (!app) notFound();

  const fields = result.ok ? result.data.fields : [];
  const envPath = result.ok ? result.data.envPath : null;
  const present = result.ok ? result.data.present : false;

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <Link
          href={`/apps/${slug}`}
          className="inline-flex items-center text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {slug}
        </Link>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">
          {t('subtitle', { version: app.version, status: app.status })}
          {envPath && (
            <>
              {' · '}
              <code className="rounded bg-muted/10 px-1 py-0.5 font-mono text-xs">
                {envPath}
              </code>
            </>
          )}
        </p>
      </header>

      {!result.ok && (
        <Card>
          <CardContent>
            <p className="text-sm text-danger" role="alert">
              {result.errorMessage}
            </p>
          </CardContent>
        </Card>
      )}

      {result.ok && !present && (
        <Card>
          <CardContent>
            <p className="text-sm text-muted">{t('noFile')}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('cardTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <EnvFormGenerator
            slug={slug}
            status={app.status}
            initialFields={fields}
          />
        </CardContent>
      </Card>
    </div>
  );
}
