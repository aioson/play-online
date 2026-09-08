import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, ExternalLink, LogIn } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { getSession } from '../../../lib/session.js';
import { prisma } from '../../../lib/db.js';
import { resolveFreeAppQuota } from '../../../lib/free-app-quota.js';
import {
  fetchMarketplaceCatalog,
  type CatalogResult,
} from '../../../lib/aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from '../../../lib/owner-bearer.js';
import { getWizardSession, startCatalogInstall } from '../../../lib/wizard-actions.js';
import { CatalogAppCard } from '../../../components/features/CatalogAppCard.js';

// Refoundation Phase 1 (AC-refound-02) — canal "Instalar do Catálogo".
// Lista os apps publicados com `targets: vps`, marca os `vps_partial` com o
// aviso do que fica reduzido (BR-refound-07) e inicia o wizard de instalação.
// Git não participa deste canal (RULE-refound-03).
//
// play-online-cloud Phase 1 (AC-cloud-04, RULE-cloud-02) — a listagem não tem
// gate por plano: toda conta vê a lista completa com FREE/PAID e o direito por
// app por linha (no card). Os desfechos da página são quatro, textualmente
// distintos: lista, catálogo vazio, identidade não aceita (com reautenticação)
// e indisponibilidade. O antigo estado de conta sem direito ao Catálogo deixou
// de existir. Lista vazia jamais representa erro.

export const dynamic = 'force-dynamic';

/** Steps em que o wizard ainda tem formulário para o operador preencher. */
const WIZARD_FORM_STEPS = new Set(['url', 'envs', 'auth', 'review']);

export default async function CatalogPage() {
  const session = await getSession();
  // O desvio para o wizard só vale enquanto a sessão apontada estiver viva. Uma
  // instalação já concluída deixaria o Catálogo inalcançável: aqui despacharia
  // para o wizard, e o wizard despacharia de volta para /apps.
  if (session.installSessionId) {
    const pending = await getWizardSession(session.installSessionId);
    if (pending.ok && WIZARD_FORM_STEPS.has(pending.data.step)) {
      redirect(`/install/wizard?sessionId=${session.installSessionId}`);
    }
    if (pending.ok && pending.data.step === 'installing') {
      redirect(`/install/stream?sessionId=${session.installSessionId}`);
    }
  }

  const t = await getTranslations('catalog');
  const owner = await resolveOwnerBearer();
  // Sem Bearer não há consulta: o painel não lista o Catálogo anonimamente.
  // Todas as causas de `owner-bearer` pedem a mesma saída do dono — entrar de
  // novo —, então convergem no estado de identidade não aceita. A razão entra
  // como diagnóstico; nunca carrega o segredo.
  const catalog: CatalogResult = owner.ok
    ? await fetchMarketplaceCatalog(owner.bearer, aiosonComBaseUrl())
    : { ok: false, reason: 'unauthenticated', errorMessage: `owner bearer ${owner.reason}` };

  // play-online-cloud Phase 4 (AC-cloud-13) — num Play hospedado
  // (`PLAY_FREE_APP_QUOTA` presente, IF-cloud-07) a página mostra o uso da
  // quota de apps FREE; sem quota, nenhuma linha aparece.
  const freeQuota = resolveFreeAppQuota(
    process.env,
    await prisma.app.count({ where: { catalogPricing: 'free' } }),
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
        {freeQuota !== 'unlimited' && (
          <p className="mt-2 text-xs text-muted">
            {t('quota.usage', { used: freeQuota.used, limit: freeQuota.limit })}
          </p>
        )}
      </header>

      {!catalog.ok && catalog.reason === 'unauthenticated' ? (
        <div className="rounded-md border border-warning/30 bg-warning/5 p-4">
          <div className="flex items-start gap-2">
            <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-fg">{t('unauthenticated.title')}</p>
              <p className="mt-1 text-sm text-muted">{t('unauthenticated.body')}</p>
              <Link
                href="/login"
                className="mt-3 inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90"
              >
                {t('unauthenticated.cta')}
              </Link>
            </div>
          </div>
        </div>
      ) : !catalog.ok ? (
        <div className="rounded-md border border-warning/30 bg-warning/5 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-fg">{t('unavailable.title')}</p>
              <p className="mt-1 text-sm text-muted">{t('unavailable.body')}</p>
              <p className="mt-2 font-mono text-xs text-muted">{catalog.errorMessage}</p>
            </div>
          </div>
        </div>
      ) : catalog.apps.length === 0 ? (
        <div className="rounded-md border border-border bg-card p-6">
          <p className="text-sm font-medium">{t('empty.title')}</p>
          <p className="mt-1 text-sm text-muted">{t('empty.body')}</p>
          <Link
            href="https://aioson.com/apps"
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary-ink hover:underline"
          >
            {t('empty.browseCta')}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.apps.map((app) => (
            <li key={app.slug}>
              <CatalogAppCard app={app} installAction={startCatalogInstall} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
