#!/usr/bin/env node
// play-desktop-vps-bridge (CAP-pdvb-release, PROM-08, RULE-pdvb-14) — builds a
// release of the Play Online for a VPS of the person:
//
//   1. the images of `docker/vps/` (core with the Play API, panel, proxy) and
//      the platform database mirrored, pushed to a registry, each pinned by
//      the digest the push returns;
//   2. `install.sh` assembled into one file: the Docker engine block inline,
//      its pins (version, digests, measured lists, host CLI) written in, every
//      CR removed — a CR left anywhere fails the build;
//   3. `play-online-manifest.json` (contract §1, `schema: 1`) with the
//      installer's URL and sha256.
//
//   node scripts/release/build-release.mjs --version 1.5.0 \
//     --registry ghcr.io/aioson --out dist/release \
//     --installer-url https://github.com/aioson/play-online-releases/releases/download/v1.5.0/install.sh
//
// The bench builds the same way into its local registry (`--registry
// localhost:5000/aioson`) with the lists it measured on its Plain OS VPS
// (`--lists`). `--public` refuses lists that were never measured.

import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const DEFAULT_MANIFEST_URL =
  'https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json';
export const DEFAULT_AIOSON_COM_URL = 'https://aioson.com';
export const MARIADB_SOURCE_IMAGE = 'mariadb:11.4';

const ENGINE_BEGIN = '# @@docker-engine:begin';
const ENGINE_END = '# @@docker-engine:end';
const PINS_BEGIN = '# @@release-pins:begin';
const PINS_END = '# @@release-pins:end';

const DIGEST_REF = /^[a-z0-9.:/_-]+@sha256:[0-9a-f]{64}$/;

function stripCr(text) {
  return text.replace(/\r/g, '');
}

function shellWord(value) {
  const text = String(value);
  if (/[\r\n]/.test(text)) throw new Error(`a pinned value may not span lines: ${JSON.stringify(text)}`);
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

function between(text, begin, end, what) {
  const start = text.indexOf(begin);
  const stop = text.indexOf(end);
  if (start < 0 || stop < 0 || stop < start) throw new Error(`${what}: markers ${begin} … ${end} not found`);
  return { before: text.slice(0, start), after: text.slice(stop + end.length) };
}

/** The bash that replaces the release pins of the Docker engine block. */
export function renderPins({ version, images, lists, aiosonComUrl, manifestUrl, aptLockTimeout, hostCli, updateUnits = { path: '', service: '' }, uninstallScript = readFileSync(join(REPO, 'scripts/uninstall.sh'), 'utf8') }) {
  for (const key of PINNED_IMAGES) {
    if (!DIGEST_REF.test(images[key] ?? '')) throw new Error(`image ${key} must be pinned by digest (got ${images[key]})`);
  }
  if (!/^[0-9A-Za-z.+-]+$/.test(version)) throw new Error(`version ${version} is not a release version`);
  const words = (list) => shellWord(list.join(' '));
  const systems = lists.systems.map((system) => `${system.id}:${system.version_id}`);
  const cases = lists.systems
    .filter((system) => system.base_packages.length > 0)
    .map((system) => `    ${system.id}-${system.version_id}) printf '%s\\n' ${system.base_packages.map(shellWord).join(' ')} ;;`);
  const cli = stripCr(hostCli);
  if (cli.includes('\nAIOSON_HOST_CLI_EOF\n')) throw new Error('the host CLI contains the heredoc terminator');
  const unit = (text) => stripCr(text).replace(/\n+$/, '');
  const uninstaller = unit(uninstallScript);
  if (uninstaller.split('\n').includes('AIOSON_UNINSTALL_EOF')) throw new Error('the uninstaller contains the heredoc terminator');
  return [
    PINS_BEGIN,
    `DK_PLAY_VERSION=${shellWord(version)}`,
    `DK_IMAGE_CORE=${shellWord(images.core)}`,
    `DK_IMAGE_PANEL=${shellWord(images.panel)}`,
    `DK_IMAGE_PROXY=${shellWord(images.proxy)}`,
    `DK_IMAGE_MARIADB=${shellWord(images.mariadb)}`,
    `DK_IMAGE_AUTH=${shellWord(images.auth)}`,
    `DK_IMAGE_PORTAL=${shellWord(images.portal)}`,
    `DK_AIOSON_COM_URL=${shellWord(aiosonComUrl)}`,
    `DK_RELEASE_MANIFEST_URL=${shellWord(manifestUrl)}`,
    `DK_SYSTEMS=${words(systems)}`,
    `DK_ARCHITECTURES=${words(lists.architectures)}`,
    `DK_MIN_MEMORY_MB=${Number(lists.min_memory_mb)}`,
    `DK_MIN_DISK_FREE_MB=${Number(lists.min_disk_free_mb)}`,
    `DK_SWAP_BELOW_MB=${Number(lists.swap_below_mb)}`,
    `DK_DOCKER_MAJOR=${Number(lists.docker_major)}`,
    `DK_APT_LOCK_TIMEOUT=${Number(aptLockTimeout)}`,
    `DK_HOSTING_AGENTS=${words(lists.hosting_agents)}`,
    `DK_ALLOWED_SERVICES=${words(lists.allowed_services)}`,
    `DK_ALLOWED_LISTEN_PORTS=${words(lists.allowed_listen_ports.map(String))}`,
    `DK_ALLOWED_USERS=${words(lists.allowed_users)}`,
    `DK_ALLOWED_CRON_FILES=${words(lists.allowed_cron_files)}`,
    'dk_base_packages() {',
    '  case "$1" in',
    ...cases,
    '    *) return 1 ;;',
    '  esac',
    '}',
    'dk_write_host_cli() {',
    "  cat > \"$1\" <<'AIOSON_HOST_CLI_EOF'",
    cli.endsWith('\n') ? cli.slice(0, -1) : cli,
    'AIOSON_HOST_CLI_EOF',
    '  chmod 0755 "$1"',
    '}',
    // Phase 6: the units that run an update the Play asked for, on the host.
    'dk_write_update_units() {',
    "  cat > \"$1/aioson-play-online-update.path\" <<'AIOSON_UNIT_EOF'",
    unit(updateUnits.path),
    'AIOSON_UNIT_EOF',
    "  cat > \"$1/aioson-play-online-update.service\" <<'AIOSON_UNIT_EOF'",
    unit(updateUnits.service),
    'AIOSON_UNIT_EOF',
    '}',
    'dk_write_uninstaller() {',
    "  cat > \"$1\" <<'AIOSON_UNINSTALL_EOF'",
    uninstaller,
    'AIOSON_UNINSTALL_EOF',
    '  chmod 0700 "$1"',
    '}',
    PINS_END,
  ].join('\n');
}

/** `install.sh` as one file: the engine block inline with its pins, no CR anywhere. */
export function assembleInstaller({ installSh, engineBlock, ...pins }) {
  const installer = stripCr(installSh);
  const block = stripCr(engineBlock);
  const outer = between(installer, ENGINE_BEGIN, ENGINE_END, 'install.sh');
  const inner = between(block, PINS_BEGIN, PINS_END, 'install-docker-engine.sh');
  const assembled = `${outer.before}${ENGINE_BEGIN}\n${inner.before}${renderPins(pins)}${inner.after.replace(/\n+$/, '\n')}${ENGINE_END}${outer.after}`;
  if (assembled.includes('\r')) throw new Error('the assembled installer still has a CR');
  if (assembled.includes('source "$(dirname "${BASH_SOURCE[0]}")/vps/install-docker-engine.sh"')) {
    throw new Error('the assembled installer still sources the engine block from the tree');
  }
  return assembled;
}

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Contract §1: the release manifest, `schema: 1`. */
export function buildManifest({ version, releasedAt, installerUrl, installerSha256, lists }) {
  return {
    schema: 1,
    version,
    released_at: releasedAt,
    installer: { url: installerUrl, sha256: installerSha256 },
    systems: lists.systems.map(({ id, version_id, name }) => ({ id, version_id, name })),
    architectures: lists.architectures,
    min_memory_mb: lists.min_memory_mb,
    min_disk_free_mb: lists.min_disk_free_mb,
    base_packages: Object.fromEntries(lists.systems.map((system) => [`${system.id}-${system.version_id}`, system.base_packages])),
    hosting_agents: lists.hosting_agents,
    allowed_services: lists.allowed_services,
    allowed_listen_ports: lists.allowed_listen_ports,
    allowed_users: lists.allowed_users,
    allowed_cron_files: lists.allowed_cron_files,
    forbidden: lists.forbidden,
  };
}

/** A public release ships only lists measured on real VPS of every system. */
export function assertPublishable(lists) {
  const unmeasured = lists.systems.filter((system) => system.base_packages.length === 0).map((system) => `${system.id}-${system.version_id}`);
  if (lists.measured !== true || unmeasured.length > 0) {
    throw new Error(`a public release needs measured lists (unmeasured: ${unmeasured.join(', ') || 'measured=false'})`);
  }
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

function docker(args, opts = {}) {
  const result = spawnSync('docker', args, { cwd: REPO, encoding: 'utf8', stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', env: { ...process.env, DOCKER_BUILDKIT: '1' } });
  if (result.status !== 0) throw new Error(`docker ${args.slice(0, 3).join(' ')} … exited ${result.status}`);
  return result.stdout ?? '';
}

function pushForDigest(tag) {
  const out = docker(['push', tag], { capture: true });
  process.stdout.write(out);
  const digest = /digest: (sha256:[0-9a-f]{64})/.exec(out)?.[1];
  if (!digest) throw new Error(`no digest in the push output of ${tag}`);
  return `${tag.replace(/:[^:/]+$/, '')}@${digest}`;
}

// The Auth builds from a checkout of `aioson/auth` (`--auth-src`), with the
// loopback preload from `docker/vps` as a second named context. The portal is
// built here but started only when its address is chosen (AC-pdvb-37).
const TARGETS = {
  core: (registry, version) => ({ tag: `${registry}/play-online-core:${version}`, build: ['-f', 'docker/vps/Dockerfile', '--target', 'core'], context: '.' }),
  panel: (registry, version) => ({ tag: `${registry}/play-online-panel:${version}`, build: ['-f', 'docker/vps/Dockerfile', '--target', 'panel'], context: '.' }),
  portal: (registry, version) => ({ tag: `${registry}/play-online-portal:${version}`, build: ['-f', 'docker/vps/Dockerfile', '--target', 'portal'], context: '.' }),
  proxy: (registry, version) => ({ tag: `${registry}/play-online-proxy:${version}`, build: ['-f', 'docker/vps/proxy.Dockerfile'], context: '.' }),
  auth: (registry, version, authSrc) => ({
    tag: `${registry}/play-online-auth:${version}`,
    build: ['-f', join(REPO, 'docker/vps/auth.Dockerfile'), '--build-context', `vps=${join(REPO, 'docker/vps')}`],
    context: authSrc,
  }),
};

/** Every image a release pins by digest: the five of the platform and its database. */
export const PINNED_IMAGES = ['core', 'panel', 'portal', 'proxy', 'auth', 'mariadb'];

/**
 * play-desktop-vps-bridge (CAP-pdvb-engine, RULE-pdvb-14) — the images the
 * apps are built on and their databases run, as `apps/core/src/docker/image-lock.ts`
 * names them (`lockedTags()`; a test keeps both lists equal).
 */
export const APP_LOCKED_TAGS = [
  'node:22-bookworm-slim', 'node:20-bookworm-slim',
  'postgres:17-alpine', 'postgres:16-alpine', 'postgres:15-alpine', 'postgres:14-alpine',
  'mysql:8.4', 'mysql:8.0',
  'redis:7-alpine',
];

/** Where the official images come from: Docker Hub, or a mirror of it (`mirror.gcr.io/library`). */
export const DEFAULT_APP_IMAGES_FROM = 'docker.io/library';

/**
 * Each tag to the digest of its multi-arch index, read without pulling the
 * image. A mirror of Docker Hub serves the same index digests; the bench uses
 * one so Docker Hub's anonymous limit never stops a build.
 */
export function resolveImageLock(
  tags = APP_LOCKED_TAGS,
  inspect = (ref) => docker(['buildx', 'imagetools', 'inspect', ref, '--format', '{{json .Manifest}}'], { capture: true }),
  from = DEFAULT_APP_IMAGES_FROM,
) {
  const images = {};
  for (const tag of tags) {
    const digest = JSON.parse(inspect(`${from}/${tag}`)).digest;
    if (!/^sha256:[0-9a-f]{64}$/.test(digest ?? '')) throw new Error(`no digest for ${tag}`);
    images[tag] = `${from}/${tag.split(':')[0]}@${digest}`;
  }
  return { schema: 1, images };
}

function buildImages({ registry, version, revision, skipBuild, authSrc, appImagesFrom = DEFAULT_APP_IMAGES_FROM }) {
  const images = {};
  const lock = skipBuild ? null : resolveImageLock(APP_LOCKED_TAGS, undefined, appImagesFrom);
  if (!skipBuild && !authSrc) throw new Error('--auth-src (a checkout of aioson/auth) is required to build the Auth image');
  for (const [key, target] of Object.entries(TARGETS)) {
    const { tag, build, context } = target(registry, version, authSrc && resolve(authSrc));
    if (!skipBuild) {
      const lockArg = key === 'core' ? ['--build-arg', `IMAGE_LOCK_JSON=${JSON.stringify(lock)}`] : [];
      docker(['build', ...build, '--build-arg', `BASE_REGISTRY=${appImagesFrom}`, '--build-arg', `PLAY_RELEASE_VERSION=${version}`, '--build-arg', `PLAY_RELEASE_REVISION=${revision}`, ...lockArg, '-t', tag, context]);
    }
    images[key] = pushForDigest(tag);
  }
  const mirror = `${registry}/mariadb:${MARIADB_SOURCE_IMAGE.split(':')[1]}`;
  // Pulled once: a second build reuses the image this machine already has.
  const source = appImagesFrom === DEFAULT_APP_IMAGES_FROM ? MARIADB_SOURCE_IMAGE : `${appImagesFrom}/${MARIADB_SOURCE_IMAGE}`;
  if (spawnSync('docker', ['image', 'inspect', source], { stdio: 'ignore' }).status !== 0) docker(['pull', source]);
  docker(['tag', source, mirror]);
  images.mariadb = pushForDigest(mirror);
  return images;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { out: 'dist/release', lists: 'scripts/release/measured-lists.json', aptLockTimeout: 300, public: false, skipBuild: false };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    const value = () => {
      const next = argv[++index];
      if (next === undefined) throw new Error(`${flag} needs a value`);
      return next;
    };
    switch (flag) {
      case '--version': opts.version = value(); break;
      case '--registry': opts.registry = value(); break;
      case '--out': opts.out = value(); break;
      case '--lists': opts.lists = value(); break;
      case '--installer-url': opts.installerUrl = value(); break;
      case '--manifest-url': opts.manifestUrl = value(); break;
      case '--aioson-com-url': opts.aiosonComUrl = value(); break;
      case '--apt-lock-timeout': opts.aptLockTimeout = Number(value()); break;
      case '--images': opts.images = value(); break;
      case '--skip-build': opts.skipBuild = true; break;
      case '--app-images-from': opts.appImagesFrom = value(); break;
      case '--auth-src': opts.authSrc = value(); break;
      case '--public': opts.public = true; break;
      default: throw new Error(`unknown flag ${flag}`);
    }
  }
  if (!opts.version) throw new Error('--version is required');
  if (!opts.registry && !opts.images) throw new Error('--registry (or --images with pinned digests) is required');
  return opts;
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const lists = JSON.parse(readFileSync(resolve(REPO, opts.lists), 'utf8'));
  if (opts.public) assertPublishable(lists);
  const revision = (() => {
    try {
      return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
    } catch {
      return 'unknown';
    }
  })();
  const images = opts.images
    ? JSON.parse(readFileSync(resolve(REPO, opts.images), 'utf8'))
    : buildImages({ registry: opts.registry, version: opts.version, revision, skipBuild: opts.skipBuild, authSrc: opts.authSrc ?? process.env['AUTH_SRC'], ...(opts.appImagesFrom ? { appImagesFrom: opts.appImagesFrom } : {}) });

  const installer = assembleInstaller({
    installSh: readFileSync(join(REPO, 'scripts/install.sh'), 'utf8'),
    engineBlock: readFileSync(join(REPO, 'scripts/vps/install-docker-engine.sh'), 'utf8'),
    hostCli: readFileSync(join(REPO, 'scripts/vps/aioson-play-online'), 'utf8'),
    updateUnits: {
      path: readFileSync(join(REPO, 'scripts/vps/aioson-play-online-update.path'), 'utf8'),
      service: readFileSync(join(REPO, 'scripts/vps/aioson-play-online-update.service'), 'utf8'),
    },
    version: opts.version,
    images,
    lists,
    aiosonComUrl: opts.aiosonComUrl ?? DEFAULT_AIOSON_COM_URL,
    manifestUrl: opts.manifestUrl ?? DEFAULT_MANIFEST_URL,
    aptLockTimeout: opts.aptLockTimeout,
  });
  const installerSha256 = sha256(installer);
  const installerUrl = opts.installerUrl
    ?? `https://github.com/aioson/play-online-releases/releases/download/v${opts.version}/install.sh`;
  const manifest = buildManifest({
    version: opts.version,
    releasedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    installerUrl,
    installerSha256,
    lists,
  });

  const out = resolve(REPO, opts.out);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'install.sh'), installer, { mode: 0o755 });
  writeFileSync(join(out, 'install.sh.sha256'), `${installerSha256}  install.sh\n`);
  writeFileSync(join(out, 'play-online-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(out, 'images.json'), `${JSON.stringify(images, null, 2)}\n`);
  console.log(`release ${opts.version}: installer sha256 ${installerSha256}`);
  for (const [key, ref] of Object.entries(images)) console.log(`  ${key}: ${ref}`);
  return { installer, installerSha256, manifest, images };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(`build-release: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
