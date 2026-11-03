import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { installForm } from '../../src/db-servers/install-form.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-11, AC-bgr-23) — which
// Play can install database servers: the VPS with the helper's sockets, not
// the release image (nor the hosted instance it runs), and a VPS from before
// this feature is told to run install.sh again.

const REPO = join(import.meta.dirname, '..', '..', '..', '..');

describe('installForm', () => {
  it('a VPS with the helper sockets installs servers', () => {
    expect(installForm({ env: {}, helperAvailable: true })).toBe('vps');
  });

  it('a VPS installed before the helper is legacy_vps ("rode o install.sh de novo")', () => {
    expect(installForm({ env: {}, helperAvailable: false })).toBe('legacy_vps');
  });

  it('the release image never installs servers, even where a socket path happens to exist', () => {
    expect(installForm({ env: { PLAY_INSTALL_FORM: 'image' }, helperAvailable: false })).toBe('image');
    expect(installForm({ env: { PLAY_INSTALL_FORM: 'image' }, helperAvailable: true })).toBe('image');
  });

  it("the image's entrypoint writes the marker into the runtime .env", () => {
    const entrypoint = readFileSync(join(REPO, 'docker', 'release', 'entrypoint.sh'), 'utf8');
    expect(entrypoint).toMatch(/upsert_env_var PLAY_INSTALL_FORM\s+image/);
  });
});
