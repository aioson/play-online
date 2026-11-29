import { describe, expect, it } from 'vitest';

import { openGitHubToken, sealGitHubToken } from '../../src/lifecycle/github-token-crypto.js';

const ROOT_SECRET = 'synthetic-root-secret-0123456789abcdef';
const TOKEN = 'gho_syntheticFixtureToken';
// The same fixture is opened on the other side of the Play: this format is shared.
const FIXTURE = 'v1.AAECAwQFBgcICQoL.-DPSuUam9aDtIOFJ_e84dg.s8js1W1x2HJM-4uK7_JC5wq-CMlLZrigoA';

describe('SF-canal-repositorio-09: the GitHub token at rest', () => {
  it('holds nothing of the token, and comes back with the same secret', () => {
    const sealed = sealGitHubToken(TOKEN, ROOT_SECRET);
    expect(sealed).not.toContain(TOKEN);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(openGitHubToken(sealed, ROOT_SECRET)).toBe(TOKEN);
  });

  it('never seals the same way twice', () => {
    expect(sealGitHubToken(TOKEN, ROOT_SECRET)).not.toBe(sealGitHubToken(TOKEN, ROOT_SECRET));
  });

  it('fits the column for the tokens GitHub issues today', () => {
    expect((sealGitHubToken('gho_' + 'x'.repeat(100), ROOT_SECRET)).length).toBeLessThanOrEqual(255);
  });

  it('opens what the other side sealed', () => {
    expect(openGitHubToken(FIXTURE, ROOT_SECRET)).toBe(TOKEN);
  });

  it('a value from before this format is the token itself, until the boot seals it', () => {
    expect(openGitHubToken('gho_stored_in_the_clear', ROOT_SECRET)).toBe('gho_stored_in_the_clear');
  });

  it('a tampered value opens nothing', () => {
    const sealed = sealGitHubToken(TOKEN, ROOT_SECRET);
    expect(openGitHubToken(`${sealed.slice(0, -2)}xx`, ROOT_SECRET)).toBeNull();
  });

  it('a rotated secret opens nothing, and the owner connects the account again', () => {
    expect(openGitHubToken(sealGitHubToken(TOKEN, ROOT_SECRET), 'another-secret-0123456789abcdefghijkl')).toBeNull();
    expect(openGitHubToken(sealGitHubToken(TOKEN, ROOT_SECRET), undefined)).toBeNull();
  });
});
