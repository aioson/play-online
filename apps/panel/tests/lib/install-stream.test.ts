import { describe, expect, it, vi } from 'vitest';

// banco-do-app (AC-bda-07, QA-BDA-02) — after "Retry" on the recovery card the
// install log comes back. The core closed the stream when the attempt failed,
// so the page opens a new one once the core has started the new attempt, and
// that stream starts after the last line on screen: starting from 0 would
// replay the recovered failure as a new one and bring the card back.

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../lib/wizard-actions.js', () => ({
  advanceWizardStep: vi.fn(),
  cancelWizardSession: vi.fn(),
  releaseInstallSession: vi.fn(),
}));

import { installStreamUrl, resumeSeq } from '../../lib/install-stream.js';
import { retryInstall, type InstallFailure } from '../../components/features/wizard/useInstallRecovery.js';

const CONFLICT: InstallFailure = { step: 'provision_database', message: "a database named 'aioson_app_db_probe' already exists" };

describe('where the install log picks up (AC-bda-07)', () => {
  it('AC-bda-07: the stream opens after the last line shown — from the start the first time', () => {
    expect(installStreamUrl('sess-1', 0)).toBe('/api/install/stream?sessionId=sess-1&lastSeq=0');
    expect(installStreamUrl('sess-1', 42)).toBe('/api/install/stream?sessionId=sess-1&lastSeq=42');
    expect(installStreamUrl('a b&c', 3)).toBe('/api/install/stream?sessionId=a%20b%26c&lastSeq=3');
    expect(installStreamUrl('sess-1', -5)).toBe('/api/install/stream?sessionId=sess-1&lastSeq=0');
    expect(installStreamUrl('sess-1', Number.NaN)).toBe('/api/install/stream?sessionId=sess-1&lastSeq=0');
  });

  it("AC-bda-07: the browser's own reconnection is newer than where the stream opened; anything else is 0", () => {
    expect(resumeSeq(null, '42')).toBe('42');
    expect(resumeSeq('57', '42')).toBe('57');
    expect(resumeSeq(null, null)).toBe('0');
    expect(resumeSeq('0&lastSeq=9', null)).toBe('0');
    expect(resumeSeq('garbage', '12')).toBe('12');
    expect(resumeSeq(null, '-1')).toBe('0');
  });
});

describe('"Retry" on the recovery card (AC-bda-07)', () => {
  it('AC-bda-07: the card goes, the core starts the new attempt, and only then the stream reopens', async () => {
    const calls: string[] = [];
    await retryInstall({
      failure: CONFLICT,
      advance: async () => {
        calls.push('advance');
        return { ok: true, step: 'installing' };
      },
      showFailure: (failure) => calls.push(failure ? `card:${failure.message}` : 'card:hidden'),
      reopenStream: () => calls.push('reopen'),
    });

    expect(calls).toEqual(['card:hidden', 'advance', 'reopen']);
  });

  it('a retry the core refused brings the card back with the reason, and the stream stays closed', async () => {
    const showFailure = vi.fn();
    const reopenStream = vi.fn();

    await retryInstall({
      failure: CONFLICT,
      advance: async () => ({ ok: false, errorMessage: 'invalid transition from installing' }),
      showFailure,
      reopenStream,
    });

    expect(showFailure).toHaveBeenLastCalledWith({ step: 'provision_database', message: 'invalid transition from installing' });
    expect(reopenStream).not.toHaveBeenCalled();
  });
});
