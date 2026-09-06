import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';

import { AuthServiceCard } from '../../../components/features/AuthServiceCard.js';
import { getAuthServiceStatus, openAuthManager } from '../../../lib/auth-service-actions.js';

// auth-servico-embarcado Phase 1 (AC-ase-01, AC-ase-02, AC-ase-29) — a
// página Serviços: superfície curada de serviços de plataforma, hoje só o
// Auth embarcado. O gate de sessão vem do layout do grupo (panel), o mesmo
// das demais rotas autenticadas — e cada action revalida a sessão de novo.
// Enquanto o status é consultado, o fallback do Suspense mostra o card no
// estado "verificando" (o estado em curso de AC-ase-02).

export const dynamic = 'force-dynamic';

export default async function ServicesPage() {
  const t = await getTranslations('services');

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-secondary">{t('subtitle')}</p>
      </header>
      <Suspense fallback={<AuthServiceCard status={null} />}>
        <AuthServiceSection />
      </Suspense>
    </div>
  );
}

async function AuthServiceSection() {
  const result = await getAuthServiceStatus();
  return (
    <AuthServiceCard
      status={result.ok ? (result.status ?? null) : null}
      errorMessage={result.ok ? null : (result.errorMessage ?? null)}
      onOpenManager={openAuthManager}
    />
  );
}
