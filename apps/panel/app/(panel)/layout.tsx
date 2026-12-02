import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { ShellLayout } from '../../components/features/ShellLayout.js';
import { NavItemsProvider } from '../../components/features/Sidebar.js';
import { resolveChannelConfig } from '../../lib/channel-config.js';
import { navItemsFor } from '../../lib/nav-items.js';
import { isLlmAdminEnabled } from '../../lib/llm-actions.js';
import { prisma } from '../../lib/db.js';
import { PrismaInstallationStore } from '../../lib/installation-store.js';
import { getSession } from '../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../lib/session-store.js';

// Phase 3 (panel-ui-core, slice 30) — authenticated route group layout.
// AC-PUC-13 + AC-PUC-14: header com hostname + UserMenu; sidebar de nav.
// AC-PUC-07: ações dependem de sessão válida — gate aqui antes de renderizar.
//
// Architect Phase 3 round 2: session check em RSC (não middleware) porque
// Prisma TCP não funciona em Edge runtime. Cacheable via React `cache()`
// — Next dedup automatico per-request.
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');

  const sessionStore = new PrismaOwnerSessionStore(prisma);
  const active = await sessionStore.findActiveBySessionId(
    session.sessionId,
    new Date(),
  );
  if (!active) {
    redirect('/login');
  }

  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) redirect('/firstrun');

  // Touch last_seen (throttled to 60s — no write storm under polling).
  void sessionStore.touchLastSeen(active.id, new Date());

  // play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06): o
  // layout resolve os canais da instalação e entrega à Sidebar só os itens
  // que ela expõe. Com a config default, a nav é a mesma de sempre.
  const channelConfig = resolveChannelConfig(process.env);
  // play-online-service Phase 3 (AC-11): a entrada administrativa depende do
  // ambiente deste servico, nunca de algo que o navegador possa mandar.
  const llmAdmin = await isLlmAdminEnabled();

  return (
    <NavItemsProvider items={navItemsFor(channelConfig, { llmAdmin, docker: process.env.AIOSON_RUNTIME_ENGINE === 'docker' })}>
      <ShellLayout
        topbar={{
          hostname: installation.vpsHostname,
          ownerEmail: installation.ownerEmail,
        }}
      >
        {children}
      </ShellLayout>
    </NavItemsProvider>
  );
}
