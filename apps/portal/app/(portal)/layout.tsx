import type { ReactNode } from 'react';
import { prisma } from '../../lib/db.js';
import { getSsoUser } from '../../lib/sso-session.js';
import { ShellRoot } from '../../components/shell/ShellRoot.js';

export default async function PortalLayout({ children }: { children: ReactNode }) {
  const domain = process.env.PLAY_ONLINE_DOMAIN || undefined;

  const [apps, portalConfig, user] = await Promise.all([
    prisma.app.findMany({
      orderBy: [{ displayOrder: 'asc' }, { updatedAt: 'desc' }],
      include: {
        ports: { where: { processName: 'default' }, take: 1 },
      },
    }),
    prisma.portalConfig.findFirst().catch(() => null),
    getSsoUser(),
  ]);

  const shellApps = apps.map((a) => ({
    slug: a.slug,
    status: a.status,
    port: a.ports[0]?.port ?? 0,
    displayIcon: a.displayIcon ?? null,
    displayColor: a.displayColor ?? null,
  }));

  const companyName = portalConfig?.companyName || 'AIOSON';

  return (
    <ShellRoot
      apps={shellApps}
      companyName={companyName}
      userName={user.name}
      userEmail={user.email}
      domain={domain}
    />
  );
}
