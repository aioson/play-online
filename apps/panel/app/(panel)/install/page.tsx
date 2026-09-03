import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, ExternalLink, LogIn, Lock } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { getSession } from '../../../lib/session.js';
import {
  fetchMarketplaceCatalog,
  type CatalogResult,
} from '../../../lib/aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from '../../../lib/owner-bearer.js';
import { getWizardSession, startCatalogInstall } from '../../../lib/wizard-actions.js';
import { PUBLISH_CHANNELS } from '../../../lib/nav-items.js';
import { CatalogAppCard } from '../../../components/features/CatalogAppCard.js';

// Refoundation Phase 1 (AC-refound-02) — canal "Instalar do Catálogo".
// Lista os apps publicados com `targets: vps`, marca os `vps_partial` com o
// aviso do que fica reduzido (BR-refound-07) e inicia o wizard de instalação.
// Git não participa deste canal (RULE-refound-03).
//
// Refoundation Phase 6 (AC-refound-09) — a consulta vai sob a identidade do
// dono (RULE-refound-07) e tem cinco desfechos textualmente distintos: lista,
// catálogo vazio, identidade não aceita (com reautenticação), assinatura sem
// direito (sem reautenticação — BR-refound-10) e indisponibilidade. Lista vazia
// jamais representa erro.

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

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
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
      ) : !catalog.ok && catalog.reason === 'forbidden' ? (
        // BR-refound-10: reautenticar devolveria o dono ao mesmo estado, então
        // este estado não oferece login — nomeia a limitação da conta e mantém
        // o canal Repositório anunciado como alternativa.
        <div className="rounded-md border border-border bg-card p-4">
          <div className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-fg">{t('forbidden.title')}</p>
              <p className="mt-1 text-sm text-muted">{t('forbidden.body')}</p>
              <Link
                href={PUBLISH_CHANNELS.repository}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary-ink hover:underline"
              >
                {t('forbidden.repositoryCta')}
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
