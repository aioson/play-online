import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readContractDocument, releaseManifestSchema } from '@aioson-play-online/shared';

import { IMAGES, REPO, TEST_LISTS, bashPath, loadBuildRelease } from '../install/installer-harness.js';

// CAP-pdvb-release (RULE-pdvb-14, F3, F4) and the line-endings control of the
// plan: the installer a release publishes is one file with the Docker engine
// inline, every image pinned by digest, no CR anywhere, and the manifest of
// contract §1 carries its sha256.

const sources = () => ({
  installSh: readFileSync(join(REPO, 'scripts/install.sh'), 'utf8'),
  engineBlock: readFileSync(join(REPO, 'scripts/vps/install-docker-engine.sh'), 'utf8'),
  hostCli: readFileSync(join(REPO, 'scripts/vps/aioson-play-online'), 'utf8'),
});

const pins = {
  version: '1.5.0',
  images: IMAGES,
  lists: TEST_LISTS,
  aiosonComUrl: 'https://aioson.com',
  manifestUrl: 'https://example.test/play-online-manifest.json',
  aptLockTimeout: 300,
};

describe('the assembled installer', () => {
  it('removes every CR, even from CRLF sources, and stays valid bash', async () => {
    const release = await loadBuildRelease();
    const crlf = Object.fromEntries(Object.entries(sources()).map(([key, text]) => [key, text.replace(/\r?\n/g, '\r\n')]));
    const installer = release.assembleInstaller({ ...crlf, ...pins } as never);
    expect(installer).not.toContain('\r');
    const file = join(mkdtempSync(join(tmpdir(), 'release-')), 'install.sh');
    writeFileSync(file, installer);
    const syntax = spawnSync('bash', ['-n', bashPath(file)], { encoding: 'utf8' });
    expect(syntax.status, syntax.stderr).toBe(0);
  });

  it('carries the engine inline with the pins and no longer reads it from the tree', async () => {
    const release = await loadBuildRelease();
    const installer = release.assembleInstaller({ ...sources(), ...pins });
    expect(installer).not.toContain('source "$(dirname "${BASH_SOURCE[0]}")/vps/install-docker-engine.sh"');
    expect(installer).toContain("DK_PLAY_VERSION='1.5.0'");
    for (const ref of Object.values(IMAGES)) expect(installer).toContain(`'${ref}'`);
    expect(installer).toContain('dk_main "$@"');
    // The Docker entry points are assembled ahead of the legacy maintenance body.
    expect(installer.indexOf('# @@docker-engine:end')).toBeLessThan(installer.indexOf('# ---------- defaults ----------'));
  });

  it('embeds the host CLI byte for byte', async () => {
    const release = await loadBuildRelease();
    const installer = release.assembleInstaller({ ...sources(), ...pins });
    const dir = mkdtempSync(join(tmpdir(), 'release-cli-'));
    writeFileSync(join(dir, 'install.sh'), installer);
    const out = bashPath(join(dir, 'cli'));
    const script = bashPath(join(dir, 'install.sh'));
    const run = spawnSync('bash', ['-c', `AIOSON_INSTALL_LIB=1 source '${script}'; dk_write_host_cli '${out}'`], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(readFileSync(join(dir, 'cli'), 'utf8')).toBe(sources().hostCli.replace(/\r/g, ''));
  });

  it('AC-pdvb-16 reads the full installer when streamed into bash', async () => {
    const release = await loadBuildRelease();
    const file = join(mkdtempSync(join(tmpdir(), 'release-stdin-')), 'install.sh');
    writeFileSync(file, release.assembleInstaller({ ...sources(), ...pins }));
    const run = spawnSync('bash', ['-c', `set -o pipefail; cat '${bashPath(file)}' | AIOSON_INSTALL_LIB=1 bash`], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
  });

  it('AC-pdvb-49 the standalone Docker release can install its uninstaller', async () => {
    const release = await loadBuildRelease();
    const dir = mkdtempSync(join(tmpdir(), 'release-uninstall-'));
    const file = join(dir, 'install.sh');
    const uninstaller = readFileSync(join(REPO, 'scripts/uninstall.sh'), 'utf8').replace(/\r/g, '');
    writeFileSync(file, release.assembleInstaller({ ...sources(), ...pins, uninstallScript: uninstaller }));
    const output = join(dir, 'uninstall.sh');
    const run = spawnSync('bash', ['-c', `AIOSON_INSTALL_LIB=1 source '${bashPath(file)}'; dk_write_uninstaller '${bashPath(output)}'`], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(readFileSync(output, 'utf8')).toBe(uninstaller);
  });

  it('renders the measured base packages per system and nothing for an unmeasured one', async () => {
    const release = await loadBuildRelease();
    const lists = { ...TEST_LISTS, systems: [...TEST_LISTS.systems, { id: 'ubuntu', version_id: '26.04', codename: 'resolute', name: 'Ubuntu 26.04 LTS', base_packages: [] }] };
    const rendered = release.renderPins({ ...pins, lists, hostCli: 'echo cli\n' });
    expect(rendered).toContain("    ubuntu-24.04) printf '%s\\n' 'adduser' 'apt'");
    expect(rendered).not.toContain('ubuntu-26.04)');
    expect(rendered).toContain("DK_SYSTEMS='ubuntu:24.04 debian:12 ubuntu:26.04'");
  });

  it.each([
    ['a tag instead of a digest', { ...IMAGES, core: 'localhost:5000/aioson/play-online-core:1.5.0' }],
    ['a missing image', { ...IMAGES, proxy: undefined }],
    ['AC-pdvb-08 a release without the Auth image', { ...IMAGES, auth: undefined }],
    ['AC-pdvb-08 a release without the portal image', { ...IMAGES, portal: undefined }],
  ])('RULE-pdvb-14 refuses %s', async (_name, images) => {
    const release = await loadBuildRelease();
    expect(() => release.renderPins({ ...pins, images: images as never, hostCli: '' })).toThrow(/pinned by digest/);
  });
});

describe('AC-pdvb-37 the Auth and the portal are pinned, not started', () => {
  it('the installer pins both images and only writes them to .env; nothing pulls or runs them', async () => {
    const release = await loadBuildRelease();
    const installer = release.assembleInstaller({ ...sources(), ...pins });
    expect(installer).toContain(`DK_IMAGE_AUTH='${IMAGES.auth}'`);
    expect(installer).toContain(`DK_IMAGE_PORTAL='${IMAGES.portal}'`);
    expect(installer).toContain('dk_set_env_value PLAY_IMAGE_AUTH "$DK_IMAGE_AUTH"');
    expect(installer).toContain('dk_set_env_value PLAY_IMAGE_PORTAL "$DK_IMAGE_PORTAL"');
    const engine = installer.slice(installer.indexOf('dk_step_download()'), installer.indexOf('# Update mode'));
    for (const line of engine.split('\n').filter((l) => /DK_IMAGE_(AUTH|PORTAL)/.test(l))) {
      expect(line, line).not.toMatch(/docker (pull|run)|dk_pull|dk_run_platform/);
    }
    expect(engine).not.toMatch(/aioson-auth|aioson-portal/);
  });

  it('AC-pdvb-37 no platform route is put by the Docker engine install', async () => {
    const release = await loadBuildRelease();
    const installer = release.assembleInstaller({ ...sources(), ...pins });
    const engine = installer.slice(installer.indexOf('# @@docker-engine:begin'), installer.indexOf('# @@docker-engine:end'));
    expect(engine).not.toMatch(/publish_caddy_route|setup_caddy_full_routing|setup_caddy_auth_route|\/config\/apps\/http/);
  });
});

describe('the release manifest (contract §1)', () => {
  it('is schema 1 with the installer sha256 and the lists keyed by system', async () => {
    const release = await loadBuildRelease();
    const installer = release.assembleInstaller({ ...sources(), ...pins });
    const manifest = release.buildManifest({
      version: '1.5.0',
      releasedAt: '2026-12-01T00:00:00Z',
      installerUrl: 'https://github.com/aioson/play-online-releases/releases/download/v1.5.0/install.sh',
      installerSha256: release.sha256(installer),
      lists: TEST_LISTS,
    });
    expect(readContractDocument(releaseManifestSchema, manifest)).toMatchObject({ ok: true });
    expect(manifest.installer.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.base_packages['ubuntu-24.04']).toEqual(TEST_LISTS.systems[0]!.base_packages);
    expect(manifest.architectures).toEqual(['x86_64']);
  });

  it('a public release refuses the lists that were never measured', async () => {
    const release = await loadBuildRelease();
    const repoLists = JSON.parse(readFileSync(join(REPO, 'scripts/release/measured-lists.json'), 'utf8'));
    expect(() => release.assertPublishable(repoLists)).toThrow(/measured lists/);
    expect(() => release.assertPublishable(TEST_LISTS)).not.toThrow();
    expect(repoLists.systems.map((system: { id: string; version_id: string }) => `${system.id}-${system.version_id}`))
      .toEqual(['ubuntu-24.04', 'ubuntu-26.04', 'ubuntu-22.04', 'debian-12']);
  });
});

describe('RULE-pdvb-14 the image lock of the apps', () => {
  it('locks exactly the tags the core resolves', async () => {
    const { lockedTags } = await import('../../src/docker/image-lock.js');
    const { APP_LOCKED_TAGS } = await loadBuildRelease();
    expect([...APP_LOCKED_TAGS].sort()).toEqual(lockedTags().sort());
  });

  it('turns each tag into its index digest, and refuses a tag without one', async () => {
    const { resolveImageLock } = await loadBuildRelease();
    const digest = `sha256:${'d'.repeat(64)}`;
    expect(resolveImageLock(['redis:7-alpine'], () => JSON.stringify({ digest }))).toEqual({ schema: 1, images: { 'redis:7-alpine': `docker.io/library/redis@${digest}` } });
    expect(() => resolveImageLock(['redis:7-alpine'], () => '{}')).toThrow(/no digest/);
  });
});
