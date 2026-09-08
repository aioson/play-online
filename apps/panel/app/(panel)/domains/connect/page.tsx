import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { prisma } from '../../../../lib/db.js';
import { getDomainTargetAction } from '../../../../lib/domain-actions.js';
import {
  DomainConnectFlow,
  type DomainTargetMode,
} from '../../../../components/features/DomainConnectFlow.js';

// Refoundation Phase 2 (AC-refound-04) — a página do guia assistido: escolher
// o app, ver o destino do DNS, criar o registro no provedor, revalidar e
// emitir HTTPS. Sem SSH e sem editar arquivo no VPS.
//
// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07) — o destino
// vem de `domains.target` (IF-cloud-04): CNAME para a borda quando
// `PLAY_EDGE_TARGET` está definido, o IP público como hoje quando não está.

export const dynamic = 'force-dynamic';

export default async function DomainConnectPage() {
  const t = await getTranslations('domains.connect');

  const [apps, targetState] = await Promise.all([
    prisma.app.findMany({
      orderBy: { slug: 'asc' },
      select: {
        slug: true,
        ports: { where: { processName: 'default' }, take: 1, select: { port: true } },
      },
    }),
    getDomainTargetAction(),
  ]);

  // Um `PLAY_EDGE_TARGET` malformado (ou o core fora) volta como erro em vez
  // de cair para o modo IP: atrás de uma borda, o guia de IP simplesmente não
  // funciona, então errado-e-alto ganha de errado-e-plausível.
  const target: DomainTargetMode | null = !targetState.ok
    ? null
    : targetState.target!.kind === 'cname'
      ? { kind: 'cname', target: targetState.target!.target }
      : { kind: 'ip', detectedIp: targetState.target!.ip };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link href="/domains" className="inline-flex items-center text-sm text-muted hover:text-fg">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('back')}
        </Link>
        <h1 className="mt-1 text-xl font-semibold">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
      </header>

      {target === null ? (
        <p className="rounded-md border border-danger/30 bg-danger/5 p-4 text-sm" role="alert">
          {t('targetFailed', { message: targetState.errorMessage ?? '?' })}
        </p>
      ) : apps.length === 0 ? (
        <div className="rounded-md border border-border bg-card p-6">
          <p className="text-sm font-medium">{t('noApps.title')}</p>
          <p className="mt-1 text-sm text-muted">{t('noApps.body')}</p>
          <Link
            href="/install"
            className="mt-3 inline-flex items-center rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg"
          >
            {t('noApps.cta')}
          </Link>
        </div>
      ) : (
        <DomainConnectFlow
          apps={apps.map((app) => ({ slug: app.slug, port: app.ports[0]?.port ?? null }))}
          target={target}
        />
      )}
    </div>
  );
}
