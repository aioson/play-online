import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { REPO, bashPath } from './installer-harness.js';

// CAP-pdvb-reconnect (AC-pdvb-29, contract §5) — `aioson-play-online
// reconnect`: the marked key line swapped (the previous computer is out), the
// credential swapped, the reserve password applied, the file deleted, and one
// line `{"ok":true,"owner_user_id":"..."}`. Run for real, with `chpasswd` and
// `stat` simulated.

const KEY_OLD = 'ssh-ed25519 AAAAOLDKEY aioson-play-desktop:vps-1';
const KEY_NEW = 'ssh-ed25519 AAAANEWKEY aioson-play-desktop:vps-1';
const CREDENTIAL = 'b'.repeat(64);
const PASSWORD = 'NOVA-SENHA-DE-RESERVA-2026';

function host(withMark = true, passwordAccepted = true) {
  const dir = mkdtempSync(join(tmpdir(), 'host-cli-'));
  const bin = join(dir, 'bin');
  const etc = join(dir, 'etc');
  const ssh = join(dir, 'ssh');
  mkdirSync(bin, { recursive: true });
  mkdirSync(etc, { recursive: true });
  mkdirSync(ssh, { recursive: true });
  writeFileSync(join(bin, 'chpasswd'), `#!/usr/bin/env bash\ncat > "${bashPath(join(dir, 'chpasswd.stdin'))}"\nexit ${passwordAccepted ? 0 : 1}\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'stat'), '#!/usr/bin/env bash\necho 600\n', { mode: 0o755 });
  if (process.platform === 'win32') {
    // MSYS cannot set Unix modes; the modes are the Linux bench's to prove.
    writeFileSync(join(bin, 'chmod'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });
    writeFileSync(join(bin, 'install'), [
      '#!/usr/bin/env bash',
      'dirs=0; args=()',
      'while [[ $# -gt 0 ]]; do case "$1" in -d) dirs=1; shift ;; -m) shift 2 ;; *) args+=("$1"); shift ;; esac; done',
      'if (( dirs )); then mkdir -p "${args[@]}"; else cp "${args[0]}" "${args[1]}"; fi',
      '',
    ].join('\n'), { mode: 0o755 });
  }
  writeFileSync(join(ssh, 'authorized_keys'), `ssh-ed25519 AAAAPERSON person@laptop\n${KEY_OLD}\n`);
  if (withMark) writeFileSync(join(etc, 'install.json'), JSON.stringify({ schema: 1, installation_id: 'i', owner_user_id: 'usr_42', version: '1.5.0', installed_at: 'x', installed_by: 'play-desktop' }));
  const secrets = join(dir, 'reconnect.env');
  writeFileSync(secrets, `PLAY_PUBLIC_KEY=${KEY_NEW}\nPLAY_API_CREDENTIAL=${CREDENTIAL}\nPLAY_RESERVE_PASSWORD=${PASSWORD}\n`, { mode: 0o600 });
  const shellEnv = join(dir, 'bash-env');
  writeFileSync(shellEnv, `export PATH='${bashPath(bin)}':"$PATH"\n`);
  const script = join(dir, 'aioson-play-online');
  writeFileSync(script, readFileSync(join(REPO, 'scripts/vps/aioson-play-online'), 'utf8').replace(/\r/g, ''));
  const run = (args = ['reconnect', '--secrets-file', bashPath(secrets)]) => spawnSync('bash', [bashPath(script), ...args], {
    encoding: 'utf8',
    env: { ...process.env, BASH_ENV: bashPath(shellEnv), AIOSON_ETC_DIR: bashPath(etc), AIOSON_SSH_DIR: bashPath(ssh) },
  });
  return { dir, bin, etc, ssh, secrets, run };
}

describe('AC-pdvb-29 aioson-play-online reconnect', () => {
  it('AC-pdvb-29 swaps the key, the credential and the password, deletes the file and prints the owner', () => {
    const h = host();
    const out = h.run();
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout.trim().split('\n').at(-1)).toBe('{"ok":true,"owner_user_id":"usr_42"}');
    const keys = readFileSync(join(h.ssh, 'authorized_keys'), 'utf8');
    expect(keys).toContain(KEY_NEW);
    expect(keys).not.toContain('AAAAOLDKEY');
    expect(keys).toContain('person@laptop');
    expect(readFileSync(join(h.etc, 'play-api', 'credential.sha256'), 'utf8').trim()).toMatch(/^[0-9a-f]{64}$/);
    expect(readFileSync(join(h.etc, 'play-api', 'credential.sha256'), 'utf8')).not.toContain(CREDENTIAL);
    expect(readFileSync(join(h.dir, 'chpasswd.stdin'), 'utf8')).toBe(`root:${PASSWORD}\n`);
    expect(existsSync(h.secrets)).toBe(false);
    // §7: nothing secret on the output.
    for (const secret of [CREDENTIAL, PASSWORD, 'AAAANEWKEY']) expect(out.stdout + out.stderr).not.toContain(secret);
  });

  it('AC-pdvb-29 a VPS without the mark answers ok:false and changes nothing', () => {
    const h = host(false);
    const out = h.run();
    expect(out.status).toBe(1);
    expect(JSON.parse(out.stdout.trim())).toMatchObject({ ok: false });
    expect(readFileSync(join(h.ssh, 'authorized_keys'), 'utf8')).toContain('AAAAOLDKEY');
    expect(existsSync(h.secrets)).toBe(false);
  });

  it('AC-pdvb-29 preserves existing access when the reserve password cannot be set', () => {
    const h = host(true, false);
    const out = h.run();
    expect(out.status).toBe(1);
    expect(readFileSync(join(h.ssh, 'authorized_keys'), 'utf8')).toContain(KEY_OLD);
    expect(existsSync(join(h.etc, 'play-api', 'credential.sha256'))).toBe(false);
    expect(existsSync(h.secrets)).toBe(false);
  });
});

describe('panel exposure from the host CLI', () => {
  it('AC-pdvb-47 passes open and close to the same core command verbatim', () => {
    const h = host();
    writeFileSync(join(h.bin, 'docker'), '#!/usr/bin/env bash\nprintf "%s\\n" "$@"\nexit 7\n', { mode: 0o755 });
    const command = ['exec', '-w', '/opt/aioson/play-online-src/apps/core', 'aioson-core', 'node', 'dist/cli/index.js', 'panel-internet'];
    for (const action of [['open', 'panel.example.com'], ['close']]) {
      const out = h.run(['panel-internet', ...action]);
      expect(out.status).toBe(7);
      expect(out.stdout.trim().split(/\r?\n/)).toEqual([...command, ...action]);
    }
  });
});
