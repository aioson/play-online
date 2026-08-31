import { FolderKanban, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card.js';
import { createProjectAction } from '../../../lib/paas-actions.js';
import { listProjectsWithServices } from '../../../lib/paas-data.js';

// UI PaaS (dokploy-inspired-paas) — área Projects, Flow 1/2 do PRD.
// Lista Project → Environment default → Services via API interna; criação
// de projeto por server action (form nativo, sem JS obrigatório).

export const dynamic = 'force-dynamic';

type ServiceStatus =
  | 'draft'
  | 'queued'
  | 'building'
  | 'running'
  | 'stopped'
  | 'failed'
  | 'degraded'
  | 'archived';

const STATUS_TONES: Record<ServiceStatus, { dot: string; label: string }> = {
  running: { dot: 'bg-success', label: 'text-success' },
  building: { dot: 'bg-primary animate-pulse', label: 'text-primary' },
  queued: { dot: 'bg-primary', label: 'text-primary' },
  draft: { dot: 'bg-muted', label: 'text-muted' },
  stopped: { dot: 'bg-muted', label: 'text-muted' },
  degraded: { dot: 'bg-warning', label: 'text-warning' },
  failed: { dot: 'bg-danger', label: 'text-danger' },
  archived: { dot: 'bg-muted', label: 'text-muted' },
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string }>;
}) {
  const [rows, params, t] = await Promise.all([
    listProjectsWithServices(),
    searchParams,
    getTranslations('projects'),
  ]);

  const banner = params.error
    ? { tone: 'danger' as const, text: t(`errors.${normalizeError(params.error)}`) }
    : params.created
      ? { tone: 'success' as const, text: t('createdBanner', { slug: params.created }) }
      : null;

  return (
    <div className="space-y-4">
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle')}</p>
        </div>
        <span className="text-sm text-muted">{t('count', { count: rows.length })}</span>
      </header>

      {banner && (
        <div
          role="status"
          className={`rounded border px-3 py-2 text-sm ${
            banner.tone === 'danger'
              ? 'border-danger/40 bg-danger/5 text-danger'
              : 'border-success/40 bg-success/5 text-success'
          }`}
        >
          {banner.text}
        </div>
      )}

      <details className="group rounded border border-border bg-card">
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium hover:bg-card-hover">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('create.cta')}
        </summary>
        <form action={createProjectAction} className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-secondary">{t('create.name')}</span>
            <input
              name="name"
              required
              maxLength={120}
              placeholder={t('create.namePlaceholder')}
              className="rounded border border-border bg-bg px-3 py-2 font-mono text-sm outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-secondary">{t('create.slug')}</span>
            <input
              name="slug"
              required
              pattern="[a-z][a-z0-9-]{0,62}[a-z0-9]"
              maxLength={64}
              placeholder="bookstore"
              className="rounded border border-border bg-bg px-3 py-2 font-mono text-sm outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="text-secondary">{t('create.description')}</span>
            <input
              name="description"
              maxLength={2000}
              placeholder={t('create.descriptionPlaceholder')}
              className="rounded border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:opacity-90"
            >
              {t('create.submit')}
            </button>
            <span className="ml-3 text-xs text-muted">{t('create.hint')}</span>
          </div>
        </form>
      </details>

      {rows.length === 0 ? (
        <div className="rounded border border-dashed border-border p-8 text-center">
          <p className="text-sm font-medium">{t('empty.title')}</p>
          <p className="mt-1 text-sm text-muted">{t('empty.body')}</p>
        </div>
      ) : (
        rows.map(({ project, services }) => (
          <Card key={project.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderKanban className="h-4 w-4" aria-hidden="true" />
                {project.name}
                <code className="rounded bg-muted/10 px-1.5 py-0.5 font-mono text-xs text-muted">
                  {project.slug}
                </code>
              </CardTitle>
              <CardDescription>
                {project.description ?? t('project.noDescription')}
                {' · '}
                {t('project.serviceCount', { count: services.length })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {services.length === 0 ? (
                <p className="py-2 text-sm text-muted">{t('project.noServices')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {services.map((service) => {
                    const tone = STATUS_TONES[service.status as ServiceStatus] ?? STATUS_TONES.draft;
                    return (
                      <li
                        key={service.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-mono text-sm">{service.slug}</span>
                          <div className="text-xs text-muted">
                            {t(`serviceType.${service.type}`)}
                            {' · '}
                            <span className="font-mono">{service.runtime}</span>
                            {service.sourceKind && (
                              <>
                                {' · '}
                                <span className="font-mono">{service.sourceKind}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-2 text-xs font-medium ${tone.label}`}>
                          <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
                          {t(`serviceStatus.${service.status}`)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function normalizeError(error: string): 'invalid_input' | 'slug_taken' | 'create_failed' {
  if (error === 'invalid_input' || error === 'slug_taken') return error;
  return 'create_failed';
}
