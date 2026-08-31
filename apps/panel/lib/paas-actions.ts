'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { paasNameSchema, paasSlugSchema } from '@aioson-play-online/shared';

import { mutationCall } from './internal-api.js';

// UI PaaS — mutations passam pela API interna; a atribuição de ator (SF-04)
// vai no header x-actor-user injetado pelo internal-api.ts, nunca no body.

export async function createProjectAction(formData: FormData): Promise<void> {
  const slug = paasSlugSchema.safeParse(String(formData.get('slug') ?? '').trim());
  const name = paasNameSchema.safeParse(String(formData.get('name') ?? '').trim());
  const description = String(formData.get('description') ?? '').trim();

  if (!slug.success || !name.success) {
    redirect('/projects?error=invalid_input');
  }

  const result = await mutationCall('projects.create', {
    slug: slug.data,
    name: name.data,
    ...(description ? { description } : {}),
  });

  if (!result.ok) {
    const reason = result.code === 'CONFLICT' ? 'slug_taken' : 'create_failed';
    redirect(`/projects?error=${reason}`);
  }

  revalidatePath('/projects');
  redirect(`/projects?created=${slug.data}`);
}
