import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db.js';
import { fetchAllWidgets } from '../../../../lib/widget-fetcher.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const apps = await prisma.app.findMany({
    where: { widgetEnabled: true },
    orderBy: [{ displayOrder: 'asc' }, { updatedAt: 'desc' }],
    include: {
      ports: { where: { processName: 'default' }, take: 1 },
    },
  });

  const appsForWidget = apps
    .map((a) => ({
      slug: a.slug,
      port: a.ports[0]?.port ?? 0,
      status: a.status,
      displayIcon: a.displayIcon ?? null,
      displayColor: a.displayColor ?? null,
    }))
    .filter((a) => a.port > 0);

  const results = await fetchAllWidgets(appsForWidget);

  return NextResponse.json({ apps: results });
}
