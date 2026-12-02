import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AppImageBuilder, PackageInvalidError, readPackageFacts, renderAppDockerfile } from '../../src/docker/app-image.js';
import { DockerCommandError } from '../../src/docker/client.js';
import { ImageLock } from '../../src/docker/image-lock.js';
import { FakeDocker } from './fake-docker.js';

// CAP-pdvb-app-image (AC-pdvb-05, AC-pdvb-06, RULE-pdvb-14) — a package
// without a Dockerfile becomes an image: the lockfile picks the package
// manager, the scripts say whether there is a build, the base image comes
// pinned from the release's lock, and a failed build is `package_invalid`.

function pkg(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'pkg-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

const PACKAGE = JSON.stringify({ name: 'loja', scripts: { start: 'node server.js', build: 'tsc' }, engines: { node: '>=20' } });

describe('AC-pdvb-05 the package manager comes from the lockfile', () => {
  it.each([
    ['package-lock.json', 'npm', 'npm ci --no-audit --no-fund', 'npm run build'],
    ['pnpm-lock.yaml', 'pnpm', 'pnpm install --frozen-lockfile', 'pnpm run build'],
    ['yarn.lock', 'yarn', 'yarn install --frozen-lockfile', 'yarn run build'],
  ])('%s → %s', (lockfile, manager, install, build) => {
    const facts = readPackageFacts(pkg({ 'package.json': PACKAGE, [lockfile]: '' }));
    expect(facts).toMatchObject({ manager, nodeVersion: '20', hasBuild: true, hasPrisma: false });
    const dockerfile = renderAppDockerfile(facts, 'node:20-bookworm-slim@sha256:' + 'a'.repeat(64));
    expect(dockerfile).toContain(`FROM node:20-bookworm-slim@sha256:${'a'.repeat(64)}`);
    expect(dockerfile).toContain(install);
    expect(dockerfile).toContain(`RUN ${build}`);
    expect(dockerfile).toContain('USER node');
  });

  it('generates the Prisma client, with OpenSSL, when the package has a schema', () => {
    const schema = 'generator client {\n  provider = "prisma-client-js"\n}\ndatasource db { provider = "postgresql" }';
    const facts = readPackageFacts(pkg({ 'package.json': PACKAGE, 'package-lock.json': '', 'prisma/schema.prisma': schema }));
    expect(renderAppDockerfile(facts, 'node')).toMatch(/openssl[\s\S]*prisma generate/);
    // Without a generator there is no client to generate; migrate still runs.
    const noClient = readPackageFacts(pkg({ 'package.json': PACKAGE, 'package-lock.json': '', 'prisma/schema.prisma': 'datasource db { provider = "postgresql" }' }));
    expect(renderAppDockerfile(noClient, 'node')).not.toContain('prisma generate');
  });

  it('a package without a lockfile, a start script or a Node it can run is package_invalid', () => {
    expect(() => readPackageFacts(pkg({ 'package.json': PACKAGE }))).toThrow(PackageInvalidError);
    expect(() => readPackageFacts(pkg({ 'package.json': '{"scripts":{}}', 'package-lock.json': '' }))).toThrow(/start script/);
    expect(() => readPackageFacts(pkg({ 'package.json': JSON.stringify({ scripts: { start: 'x' }, engines: { node: '16' } }), 'package-lock.json': '' }))).toThrow(/Node 16/);
    expect(() => readPackageFacts(pkg({}))).toThrow(/package.json/);
  });
});

describe('the build', () => {
  it('builds with BuildKit under a tag of its own, and never puts .env in the context', async () => {
    const dir = pkg({ 'package.json': PACKAGE, 'package-lock.json': '' });
    let dockerfile = '';
    let ignore = '';
    const docker = new FakeDocker().on((args) => args[0] === 'build', (args) => {
      const path = args[args.indexOf('--file') + 1]!;
      dockerfile = readFileSync(path, 'utf8');
      ignore = readFileSync(`${path}.dockerignore`, 'utf8');
      return { stdout: '', stderr: '' };
    });
    const built = await new AppImageBuilder(docker, new ImageLock({ 'node:20-bookworm-slim': 'node@sha256:' + 'b'.repeat(64) })).build({ slug: 'loja', contextDir: dir, tag: '1.0.0-abcd1234' });
    expect(built.image).toBe('aioson-app/loja:1.0.0-abcd1234');
    expect(docker.calls[0]?.args).toEqual(expect.arrayContaining(['build', '--tag', 'aioson-app/loja:1.0.0-abcd1234', dir]));
    expect(docker.calls[0]?.env['DOCKER_BUILDKIT']).toBe('1');
    expect(dockerfile).toContain(`node@sha256:${'b'.repeat(64)}`);
    expect(ignore).toMatch(/^\.env$/m);
  });

  it('AC-pdvb-06: a build that fails is package_invalid with the build log', async () => {
    const dir = pkg({ 'package.json': PACKAGE, 'package-lock.json': '' });
    const docker = new FakeDocker().on((a) => a[0] === 'build', () => new DockerCommandError('docker build exited 1: npm ERR! missing script', 1, '', 'npm ERR!'));
    await expect(new AppImageBuilder(docker, new ImageLock()).build({ slug: 'loja', contextDir: dir, tag: 't' })).rejects.toBeInstanceOf(PackageInvalidError);
  });
});

describe('the image lock', () => {
  it('picks the offered version for what the Play linked', () => {
    expect(ImageLock.pickVersion('postgresql', '16')).toBe('16');
    expect(ImageLock.pickVersion('postgresql', '16.4')).toBe('16');
    expect(ImageLock.pickVersion('postgresql', null)).toBe('17');
    expect(ImageLock.pickVersion('postgresql', '9')).toBeNull();
    expect(ImageLock.pickVersion('mysql', '8')).toBe('8.4');
    expect(new ImageLock().resolve('postgresql', '16')).toBe('postgres:16-alpine');
    expect(new ImageLock({ 'postgres:16-alpine': 'postgres@sha256:' + 'c'.repeat(64) }).isPinned('postgresql', '16')).toBe(true);
  });
});
