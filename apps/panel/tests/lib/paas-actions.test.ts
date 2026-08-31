import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state: {
    mutationResult:
      | { ok: true; data: unknown }
      | { ok: false; status: number; errorMessage: string; code?: string };
    mutations: Array<{ procedure: string; input: unknown }>;
  } = {
    mutationResult: { ok: true, data: {} },
    mutations: [],
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.mutationResult;
    }),
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
}));

import { createProjectAction } from '../../lib/paas-actions.js';

function makeForm(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) form.set(key, value);
  return form;
}

async function expectRedirect(promise: Promise<void>, path: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ path });
}

describe('createProjectAction (UI PaaS — AC-dip-PM-03)', () => {
  beforeEach(() => {
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.mutations = [];
    vi.clearAllMocks();
  });

  it('creates a project via internal API and redirects with the created slug', async () => {
    await expectRedirect(
      createProjectAction(makeForm({ slug: 'bookstore', name: 'Bookstore', description: 'Loja' })),
      '/projects?created=bookstore',
    );

    expect(mocks.state.mutations).toEqual([
      {
        procedure: 'projects.create',
        input: { slug: 'bookstore', name: 'Bookstore', description: 'Loja' },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/projects');
  });

  it('never sends actorUserId in the mutation body (SF-04)', async () => {
    await expectRedirect(
      createProjectAction(makeForm({ slug: 'attrib', name: 'Attrib', actorUserId: 'usr_forged' })),
      '/projects?created=attrib',
    );

    const input = mocks.state.mutations[0]?.input as Record<string, unknown>;
    expect(input).not.toHaveProperty('actorUserId');
  });

  it('rejects an invalid slug before calling the internal API', async () => {
    await expectRedirect(
      createProjectAction(makeForm({ slug: 'Não-Válido', name: 'X' })),
      '/projects?error=invalid_input',
    );

    expect(mocks.state.mutations).toHaveLength(0);
  });

  it('maps CONFLICT to the slug_taken error banner', async () => {
    mocks.state.mutationResult = {
      ok: false,
      status: 409,
      errorMessage: 'conflict',
      code: 'CONFLICT',
    };

    await expectRedirect(
      createProjectAction(makeForm({ slug: 'dup', name: 'Dup' })),
      '/projects?error=slug_taken',
    );
  });

  it('maps other failures to create_failed', async () => {
    mocks.state.mutationResult = { ok: false, status: 500, errorMessage: 'boom' };

    await expectRedirect(
      createProjectAction(makeForm({ slug: 'oops', name: 'Oops' })),
      '/projects?error=create_failed',
    );
  });
});
