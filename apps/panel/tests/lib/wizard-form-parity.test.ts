import { beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-07 (rule crud-surface-integrity) — paridade create-edit no par de
// formulários do canal Catálogo: cada variável de ambiente aceita na criação
// (wizard, step `envs`) continua editável depois (Editar .env), a edição atinge
// o registro certo (o app pelo slug, não o vizinho) e nada é enviado sem sessão
// de owner. O teste dirige as actions reais, não a página.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    mutationResult: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    mutations: Array<{ procedure: string; input: unknown }>;
    savedSession: Record<string, unknown>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    mutationResult: { ok: true, data: {} },
    mutations: [],
    savedSession: {},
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
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.mutationResult;
    }),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => ({
    ...(mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {}),
    save: async () => {
      mocks.state.savedSession = { ...mocks.state.savedSession };
    },
  })),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return mocks.state.activeSession;
    }
  },
}));

import { saveAppEnvAction } from '../../lib/env-actions.js';
import { advanceWizardStep, prepareWizardSession } from '../../lib/wizard-actions.js';

const CREATE_FIELDS = ['APP_KEY', 'SMTP_HOST', 'FEATURE_FLAG'] as const;

describe('catalog install: create-edit field parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.mutations = [];
  });

  it('AC-refound-07: every env accepted at install stays editable afterwards, on the right app', async () => {
    // Create — the wizard collects the envs and hands them to the core, which
    // encrypts them before they reach the database.
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'review' } };
    const created = await advanceWizardStep('sess-1', 'skip_auth', {
      env: { APP_KEY: 'k-created', SMTP_HOST: 'smtp.example.com', FEATURE_FLAG: 'on' },
    });
    expect(created).toEqual({ ok: true, step: 'review' });

    const createCall = mocks.state.mutations.at(-1)!;
    expect(createCall.procedure).toBe('installWizard.advance');
    const createdEnv = (createCall.input as { data: { env: Record<string, string> } }).data.env;
    expect(Object.keys(createdEnv).sort()).toEqual([...CREATE_FIELDS].sort());

    // Edit — the same keys go through the .env editor of one specific app.
    mocks.state.mutationResult = {
      ok: true,
      data: { slug: 'demo-app', envPath: '/opt/demo-app/.env', fieldCount: 3, restarted: 'restarted' },
    };
    const saved = await saveAppEnvAction(
      'demo-app',
      [
        { key: 'APP_KEY', value: 'k-edited' },
        { key: 'SMTP_HOST', value: 'smtp.example.com' },
        { key: 'FEATURE_FLAG', value: 'off' },
      ],
      true,
    );
    expect(saved).toMatchObject({ ok: true, restarted: 'restarted' });

    const editCall = mocks.state.mutations.at(-1)!;
    expect(editCall.procedure).toBe('apps.env.set');
    const editInput = editCall.input as { slug: string; values: Record<string, string> };

    // The edit hit the app it was asked to edit, and no field silently dropped.
    expect(editInput.slug).toBe('demo-app');
    expect(Object.keys(editInput.values).sort()).toEqual([...CREATE_FIELDS].sort());
    expect(editInput.values.APP_KEY).toBe('k-edited');
    expect(editInput.values.FEATURE_FLAG).toBe('off');

    // Only the edited app's pages are revalidated — a neighbour keeps its cache.
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith('/apps/other-app');
  });

  it('AC-refound-07: blank keys never reach persistence as empty rows', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: { slug: 'demo-app', envPath: '/opt/demo-app/.env', fieldCount: 1, restarted: 'skipped_by_caller' },
    };

    await saveAppEnvAction(
      'demo-app',
      [
        { key: '  ', value: 'orphan' },
        { key: ' APP_KEY ', value: 'trimmed' },
      ],
      false,
    );

    const input = mocks.state.mutations.at(-1)!.input as { values: Record<string, string> };
    expect(input.values).toEqual({ APP_KEY: 'trimmed' });
  });

  it('AC-refound-07: both halves of the pair refuse to run without an owner session', async () => {
    mocks.state.sessionId = undefined;

    await expect(prepareWizardSession('sess-1')).rejects.toMatchObject({ path: '/login' });
    await expect(
      advanceWizardStep('sess-1', 'advance', { env: { APP_KEY: 'x' } }),
    ).rejects.toMatchObject({ path: '/login' });
    await expect(
      saveAppEnvAction('demo-app', [{ key: 'APP_KEY', value: 'x' }], false),
    ).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it('AC-refound-02: prepare returns the env form of the published build', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: {
        checksum: 'a'.repeat(64),
        envFields: [
          {
            key: 'APP_KEY',
            defaultValue: 'changeme',
            description: 'required chave da app',
            section: 'Core',
            isSecret: true,
            isRequired: true,
          },
        ],
        envSections: ['Core'],
        vpsPartial: true,
        vpsPartialNotes: 'Sem envio de e-mail no VPS.',
        requiresAuthEmbedded: false,
      },
    };

    const result = await prepareWizardSession('sess-1');

    expect(mocks.state.mutations.at(-1)).toEqual({
      procedure: 'installWizard.prepare',
      input: { sessionId: 'sess-1' },
    });
    expect(result.ok).toBe(true);
    expect(result.data?.envFields.map((f) => f.key)).toEqual(['APP_KEY']);
    expect(result.data?.vpsPartial).toBe(true);
  });

  it('AC-refound-02: a prepare failure is reported instead of advancing the wizard', async () => {
    mocks.state.mutationResult = {
      ok: false,
      errorMessage: 'marketplace download failed (checksum_mismatch)',
    };

    const result = await prepareWizardSession('sess-1');

    expect(result).toEqual({
      ok: false,
      errorMessage: 'marketplace download failed (checksum_mismatch)',
    });
  });
});
