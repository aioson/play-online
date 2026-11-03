import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Re-running scripts/install.sh is the documented upgrade path. `systemctl
// enable --now` leaves an already running service alone, so after an upgrade
// the panel kept serving HTML from the previous build that asked for
// `/_next/static` chunks the new build had removed (found on the dev-vps bench
// during play-vivo Phase 3). Every service whose code the installer rebuilds
// has to be restarted, not only enabled.

const REPO = join(import.meta.dirname, '..', '..', '..', '..');
const install = readFileSync(join(REPO, 'scripts', 'install.sh'), 'utf8').replace(/\r\n/g, '\n');

const REBUILT_SERVICES = [
  'aioson-play-online.service',
  'aioson-auth.service',
  'aioson-panel.service',
  'aioson-portal.service',
];

describe('install.sh upgrade restarts the rebuilt services', () => {
  it('enable_and_restart enables and then restarts', () => {
    const body = /^enable_and_restart\(\) \{\n([\s\S]*?)\n\}/m.exec(install)?.[1] ?? '';
    expect(body).toContain('systemctl enable "$1"');
    expect(body).toContain('systemctl restart "$1"');
    expect(body.indexOf('systemctl enable')).toBeLessThan(body.indexOf('systemctl restart'));
  });

  it.each(REBUILT_SERVICES)('%s goes through enable_and_restart, never enable --now', (unit) => {
    expect(install).toContain(`enable_and_restart ${unit}`);
    expect(install).not.toContain(`systemctl enable --now ${unit}`);
  });
});
