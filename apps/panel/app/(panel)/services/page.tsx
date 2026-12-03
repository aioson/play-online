import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';

import { AuthServiceCard } from '../../../components/features/AuthServiceCard.js';
import { DatabaseServersSection } from '../../../components/features/services/DatabaseServersSection.js';
import { DockerServicesLoading, DockerServicesView } from '../../../components/features/services/DockerServicesView.js';
import { getAuthServiceStatus, openAuthManager } from '../../../lib/auth-service-actions.js';
import { dbServerAttentionAction, listDbServersAction } from '../../../lib/db-server-actions.js';
import { readDockerServices } from '../../../lib/docker-services-actions.js';

// auth-servico-embarcado Phase 1 (AC-ase-01, AC-ase-02, AC-ase-29) — a
// página Serviços: superfície curada de serviços de plataforma. O gate de
// sessão vem do layout do grupo (panel), o mesmo das demais rotas
// autenticadas — e cada action revalida a sessão de novo. Enquanto o status é
// consultado, o fallback do Suspense mostra o card no estado "verificando"
// (o estado em curso de AC-ase-02).
//
// bancos-gerenciados Phase 4 (CAP-bgr-servidores, CAP-bgr-sinais, AC-bgr-20,
// AC-bgr-25): "Pede atenção" quando um servidor precisa, os servidores de
// banco em linhas, e depois o card do Auth.

export const dynamic = 'force-dynamic';

export default async function ServicesPage() {
  if (process.env.AIOSON_RUNTIME_ENGINE === 'docker') {
    return (
      <Suspense fallback={<DockerServicesLoading />}>
        <DockerServices />
      </Suspense>
    );
  }
  const t = await getTranslations('services');

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-secondary">{t('subtitle')}</p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted">{t('servers.loading')}</p>}>
        <DatabaseServers />
      </Suspense>
      <Suspense fallback={<AuthServiceCard status={null} />}>
        <AuthServiceSection />
      </Suspense>
    </div>
  );
}

async function DockerServices() {
  return <DockerServicesView initial={await readDockerServices()} />;
}

async function DatabaseServers() {
  const t = await getTranslations('services');
  const [list, attention] = await Promise.all([listDbServersAction(), dbServerAttentionAction()]);
  if (!list.ok) {
    return (
      <p className="text-sm text-danger" role="alert" data-server-section-error>
        {t('servers.loadFailed')}
      </p>
    );
  }
  return <DatabaseServersSection initial={{ installForm: list.installForm, servers: list.servers, signals: attention.ok ? attention.signals : [] }} />;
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
