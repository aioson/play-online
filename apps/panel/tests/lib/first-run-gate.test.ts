import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { firstRunEnabled } from '../../lib/first-run-gate.js';

// AC-pdvb-13 (RULE-pdvb-02, RULE-pdvb-19): an install bound to the account by
// a delivery code never answers /firstrun — not the screen, not its action.

const PANEL = join(dirname(fileURLToPath(import.meta.url)), '../..');

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('../../lib/db.js', () => ({
  prisma: new Proxy({}, { get: () => { throw new Error('the gate must refuse before any query'); } }),
}));

describe('AC-pdvb-13 the first-run gate', () => {
  it('is on by default (a manual install without a code) and off with PLAY_FIRSTRUN=off', () => {
    expect(firstRunEnabled({})).toBe(true);
    expect(firstRunEnabled({ PLAY_FIRSTRUN: 'on' })).toBe(true);
    expect(firstRunEnabled({ PLAY_FIRSTRUN: 'off' })).toBe(false);
  });

  it('the screen is a 404 before it reads anything', () => {
    const page = readFileSync(join(PANEL, 'app/firstrun/page.tsx'), 'utf8');
    const body = page.slice(page.indexOf('export default async function FirstRunPage'));
    expect(body.indexOf('if (!firstRunEnabled()) notFound();')).toBeGreaterThan(0);
    expect(body.indexOf('if (!firstRunEnabled()) notFound();')).toBeLessThan(body.indexOf('installations.get()'));
  });

  it('the action refuses with first_run_disabled and touches no table', async () => {
    const saved = process.env.PLAY_FIRSTRUN;
    process.env.PLAY_FIRSTRUN = 'off';
    try {
      const { firstRunAction } = await import('../../lib/auth-actions.js');
      const form = new FormData();
      form.set('email', 'owner@example.com');
      form.set('password', 'any-password');
      await expect(firstRunAction({ ok: true } as never, form)).resolves.toMatchObject({ ok: false, reason: 'first_run_disabled' });
    } finally {
      if (saved === undefined) delete process.env.PLAY_FIRSTRUN;
      else process.env.PLAY_FIRSTRUN = saved;
    }
  });
});
