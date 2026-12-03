import type { DockerServicesSnapshot } from '@aioson-play-online/shared';
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import messages from '../../i18n/messages/pt-BR.json';

const mocks = vi.hoisted(() => ({
  active: vi.fn(),
  query: vi.fn(),
  mutation: vi.fn(),
}));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session.js', () => ({ requireSessionId: async () => 'session-id' }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class { findActiveBySessionId = mocks.active; },
}));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.query, mutationCall: mocks.mutation }));
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('login required'); } }));

import { DockerServicesContents, DockerServicesView } from '../../components/features/services/DockerServicesView.js';
import { readDockerServices, startDockerAuth } from '../../lib/docker-services-actions.js';

function snapshot(host: string | null = null): DockerServicesSnapshot {
  return {
    auth: { host, issue: host ? 'exited' : null, requested: true },
    memory: { totalMb: 1024, usedMb: 762, swapUsedMb: 210 },
    platform: [
      { name: 'aioson-db', role: 'database', state: 'running', memoryBytes: 70 * 1024 ** 2 },
      { name: 'aioson-play-api', role: 'playApi', state: 'running', memoryBytes: 15 * 1024 ** 2 },
      { name: host ? 'aioson-auth' : null, role: 'auth', state: host ? 'stopped' : 'missing', memoryBytes: null },
    ],
    apps: [{
      slug: 'loja', name: 'Loja', workbenchKey: 'app:loja', rows: [
        { name: 'aioson-app-loja', role: 'app', state: 'running', memoryBytes: null },
        { name: 'aioson-app-loja-worker-email', role: 'worker', state: 'running', memoryBytes: 20 * 1024 ** 2, worker: 'email' },
        { name: 'aioson-app-loja-db', role: 'database', state: 'stopped', memoryBytes: null },
        { name: null, role: 'redis', state: 'missing', memoryBytes: null },
      ],
    }],
  };
}

function render(element: React.ReactElement) {
  return renderToStaticMarkup(createElement(NextIntlClientProvider, { messages, locale: 'pt-BR', timeZone: 'UTC', children: element }));
}

function view(host: string | null, starting = false) {
  return render(createElement(DockerServicesContents, { snapshot: snapshot(host), starting, startFailed: false, startAuth: vi.fn() }));
}

beforeEach(() => vi.resetAllMocks());

describe('Docker Services in the panel', () => {
  it('AC-vad-22 and AC-vad-23 display platform roles, workers, measured swap, unused Redis and a database link', () => {
    const html = view(null);
    for (const value of ['API do Play', 'Worker email', '210 MB em swap', 'não usa', '/workbench?db=app%3Aloja', 'Abrir na Bancada']) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain('install.sh');
  });

  it('AC-vad-24 shows the address link before setup and the reason and Start only with a saved address', () => {
    const initial = view(null);
    expect(initial).toContain('Por que não aparece na Bancada?');
    expect(initial).toContain('Há apps que pedem login.');
    expect(initial).toContain('/settings#platform-addresses');
    expect(initial).not.toContain('>Ligar</button>');
    const stopped = view('auth.example.com');
    expect(stopped).toContain('O Auth parou com um erro.');
    expect(stopped).toContain('>Ligar</button>');
    expect(stopped).not.toContain('Dar um endereço');
  });

  it('AC-vad-25 and AC-vad-34 offer an announced retry and announce the pending Auth state', () => {
    const error = render(createElement(DockerServicesView, { initial: { kind: 'unavailable' } }));
    expect(error).toMatch(/role="alert".*O Docker não respondeu a tempo.*Tentar de novo/);
    expect(view('auth.example.com', true)).toMatch(/role="status" aria-busy="true"[^>]*>Ligando…/);
  });

  it('AC-vad-24 refuses stale panel sessions before contacting the core and sends no caller-controlled input', async () => {
    mocks.active.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(readDockerServices()).rejects.toThrow('login required');
    await expect(startDockerAuth()).rejects.toThrow('login required');
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.mutation).not.toHaveBeenCalled();
    mocks.active.mockResolvedValue({ ownerUserId: 'owner' });
    mocks.mutation.mockResolvedValue({ ok: true, data: { ok: true } });
    await expect(startDockerAuth()).resolves.toBe(true);
    expect(mocks.mutation).toHaveBeenCalledWith('dockerServices.startAuth', null);
  });
});
