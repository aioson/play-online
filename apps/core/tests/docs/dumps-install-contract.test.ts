import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17) — the install puts
// the dumps folder in place, readable by the service user only, and brings the
// engines' own dump tools on every install form; the guide says where the
// dumps are, for how long, and how to restore them.

const repo = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

describe('dumps on the install forms', () => {
  it('install.sh creates <root>/dumps with mode 0700 for the service user', () => {
    const script = read('scripts/install.sh');
    const filesystem = script.slice(script.indexOf('ensure_filesystem() {'), script.indexOf('clone_or_update_source() {'));
    expect(filesystem).toContain('mkdir -p "$ROOT/dumps"');
    expect(filesystem).toContain('chown "$USER_NAME:$USER_NAME" "$ROOT/dumps"');
    expect(filesystem).toContain('chmod 0700 "$ROOT/dumps"');
  });

  it('install.sh installs both dump clients whatever the engine, right after the database', () => {
    const script = read('scripts/install.sh');
    expect(script).toMatch(/have mysqldump \|\| missing\+=\(mariadb-client\)/);
    expect(script).toMatch(/have pg_dump \|\| missing\+=\(postgresql-client\)/);
    expect(script).toMatch(/^ensure_database\nensure_db_clients$/m);
  });

  it('the release image brings pg_dump beside the MariaDB client', () => {
    expect(read('docker/release/Dockerfile')).toMatch(/mariadb-client postgresql-client/);
  });

  it('the installation guide says where the dumps are, the 7 days and how to restore', () => {
    const guide = read('docs/installation.md');
    const section = guide.slice(guide.indexOf('## Dumps'), guide.indexOf('## Uninstall'));
    expect(section).toContain('/opt/aioson/play-online/dumps/');
    expect(section).toContain('7 days');
    expect(section).toContain('dumps_retention');
    expect(section).toMatch(/gunzip -c .* \| sudo mysql restored/);
    expect(section).toContain('pg_restore -d restored');
  });
});
