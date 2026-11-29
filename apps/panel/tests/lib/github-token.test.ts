import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openGitHubToken, sealGitHubToken } from '../../lib/github-token.js';

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', 'synthetic-root-secret-0123456789abcdef');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const TOKEN = 'gho_syntheticFixtureToken';
// The same fixture is opened on the other side of the Play: this format is shared.
const FIXTURE = 'v1.AAECAwQFBgcICQoL.-DPSuUam9aDtIOFJ_e84dg.s8js1W1x2HJM-4uK7_JC5wq-CMlLZrigoA';

describe('SF-canal-repositorio-09: the GitHub token at rest', () => {
  it('holds nothing of the token, and comes back with the same secret', () => {
    const sealed = sealGitHubToken(TOKEN);
    expect(sealed).not.toContain(TOKEN);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(openGitHubToken(sealed)).toBe(TOKEN);
  });

  it('never seals the same way twice', () => {
    expect(sealGitHubToken(TOKEN)).not.toBe(sealGitHubToken(TOKEN));
  });

  it('fits the column for the tokens GitHub issues today', () => {
    expect((sealGitHubToken('gho_' + 'x'.repeat(100))).length).toBeLessThanOrEqual(255);
  });

  it('opens what the other side sealed', () => {
    expect(openGitHubToken(FIXTURE)).toBe(TOKEN);
  });

  it('a value from before this format is the token itself, until the boot seals it', () => {
    expect(openGitHubToken('gho_stored_in_the_clear')).toBe('gho_stored_in_the_clear');
  });

  it('a tampered value opens nothing', () => {
    const sealed = sealGitHubToken(TOKEN);
    expect(openGitHubToken(`${sealed.slice(0, -2)}xx`)).toBeNull();
  });

  it('a rotated secret opens nothing, and the owner connects the account again', () => {
    const sealed = sealGitHubToken(TOKEN);
    vi.stubEnv('INTERNAL_API_SECRET', 'another-secret-0123456789abcdefghijkl');
    expect(openGitHubToken(sealed)).toBeNull();
  });
});
