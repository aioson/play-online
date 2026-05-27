'use server';

import { prisma } from './db.js';
import { revalidatePath } from 'next/cache';

export async function updatePortalConfigAction(formData: FormData): Promise<void> {
  const companyName = formData.get('companyName') as string | null;
  const primaryColor = formData.get('primaryColor') as string | null;

  await prisma.portalConfig.upsert({
    where: { id: BigInt(1) },
    update: {
      ...(companyName !== null ? { companyName } : {}),
      ...(primaryColor !== null ? { primaryColor } : {}),
    },
    create: {
      id: BigInt(1),
      companyName: companyName || 'AIOSON',
      primaryColor: primaryColor || '#22c55e',
    },
  });

  revalidatePath('/settings');
}
