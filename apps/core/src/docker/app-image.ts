import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { appResourceNames } from './app-engine.js';
import { ImageLock } from './image-lock.js';
import type { DockerCommandRunner } from './types.js';

// play-desktop-vps-bridge (CAP-pdvb-app-image, AC-pdvb-05, AC-pdvb-06) — a
// package without a Dockerfile becomes an image on the VPS. The Dockerfile is
// written from the package itself: the lockfile says the package manager
// (npm, pnpm or yarn), `engines.node` says the Node major, the scripts say
// whether there is a build, and a Prisma schema gets its client generated.
//
// The build runs in BuildKit, never in a container with the Docker socket,
// and its whole log goes to the operation. A build that fails leaves the
// image the app runs on untouched: the new image only gets its tag at the end.

export type PackageManager = 'npm' | 'pnpm' | 'yarn';

export interface PackageFacts {
  manager: PackageManager;
  nodeVersion: string;
  hasBuild: boolean;
  hasPrisma: boolean;
  /** The schema has a `generator`: its client is generated in the image. */
  prismaGenerate: boolean;
  hasStart: boolean;
  unlocked?: true;
  startScript?: 'dev';
}

export class PackageInvalidError extends Error {
  constructor(message: string, readonly buildLog = '') {
    super(message);
    this.name = 'PackageInvalidError';
  }
}

/** What the package says of itself; `PackageInvalidError` when it says too little. */
export function readPackageFacts(dir: string, options: { repository?: boolean; allowNoStart?: boolean } = {}): PackageFacts {
  let pkg: { scripts?: Record<string, string>; engines?: { node?: string } };
  try {
    pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as typeof pkg;
  } catch {
    throw new PackageInvalidError('the package has no package.json that parses');
  }
  const manager: PackageManager | null = existsSync(join(dir, 'pnpm-lock.yaml'))
    ? 'pnpm'
    : existsSync(join(dir, 'yarn.lock'))
      ? 'yarn'
      : existsSync(join(dir, 'package-lock.json'))
        ? 'npm'
        : null;
  if (!manager && !options.repository) throw new PackageInvalidError('the package has no lockfile (package-lock.json, pnpm-lock.yaml or yarn.lock)');
  const scripts = pkg.scripts ?? {};
  const nodeVersion = ImageLock.pickVersion('node', pkg.engines?.node?.match(/\d+/)?.[0] ?? null);
  if (!nodeVersion) throw new PackageInvalidError(`the package asks for Node ${pkg.engines?.node}, which this VPS does not offer`);
  const dev = !scripts['start'] && options.repository && Boolean(scripts['dev']);
  if (!scripts['start'] && !options.allowNoStart && !dev) throw new PackageInvalidError('the package has no start script');
  return {
    manager: manager ?? 'npm',
    nodeVersion,
    hasBuild: Boolean(scripts['build']),
    hasPrisma: existsSync(join(dir, 'prisma', 'schema.prisma')),
    prismaGenerate: /^\s*generator\s+\w+\s*\{/m.test(readIfExists(join(dir, 'prisma', 'schema.prisma'))),
    hasStart: Boolean(scripts['start']),
    ...(!manager ? { unlocked: true as const } : {}),
    ...(dev ? { startScript: 'dev' as const } : {}),
  };
}

function readIfExists(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

const INSTALL: Record<PackageManager, string> = {
  npm: 'npm ci --no-audit --no-fund',
  pnpm: 'corepack enable && pnpm install --frozen-lockfile',
  yarn: 'corepack enable && yarn install --frozen-lockfile --non-interactive',
};

const RUN: Record<PackageManager, (script: string) => string> = {
  npm: (s) => `npm run ${s}`,
  pnpm: (s) => `pnpm run ${s}`,
  yarn: (s) => `yarn run ${s}`,
};

/** The Dockerfile of a package; `baseImage` comes pinned from the image lock. */
const PUBLIC_BUILD_ENV = ['VITE_AIOSON_AUTH_URL', 'VITE_AIOSON_AUTH_BINDING_ID', 'VITE_AIOSON_AUTH_EMBEDDED'];

// Legacy Catalog and Repository builds bind their allocated port to the
// process's loopback. Docker forwards to the app's bridge interface.
const APP_PORT_PRELOAD = `
const net = require('node:net');
const listen = net.Server.prototype.listen;
const loopback = new Set(['localhost', '127.0.0.1', '::1']);
net.Server.prototype.listen = function (...args) {
  const endpoint = args[0];
  const port = Number(process.env.PORT);
  if (port && Number(endpoint) === port && loopback.has(args[1])) {
    args[1] = '0.0.0.0';
  } else if (port && endpoint && typeof endpoint === 'object' && Number(endpoint.port) === port && loopback.has(endpoint.host)) {
    args[0] = { ...endpoint, host: '0.0.0.0' };
  }
  return listen.apply(this, args);
};
`.trim();

export function renderAppDockerfile(facts: PackageFacts, baseImage: string, options: Pick<BuildAppImageInput, 'embeddedAuth' | 'publicEnv' | 'exposeLegacyPort'> = {}): string {
  const lines = [
    '# Written by the Play Online from the package (play-desktop-vps-bridge).',
    `FROM ${baseImage}`,
    // Corepack fetches pnpm and yarn without asking (a build has no one to answer).
    'ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false COREPACK_ENABLE_DOWNLOAD_PROMPT=0',
    'WORKDIR /app',
    'COPY . .',
    // `NODE_ENV=production` would skip the dev dependencies a build needs.
    `RUN NODE_ENV=development ${facts.unlocked ? 'npm install --no-audit --no-fund' : INSTALL[facts.manager]}`,
  ];
  if (options.embeddedAuth) lines.push(`RUN NODE_ENV=development ${facts.manager === 'npm' ? 'npm install --no-save' : `${facts.manager} add`} @aioson/auth-sdk bcryptjs`);
  // Prisma's engines link against OpenSSL, which the slim image leaves out.
  if (facts.hasPrisma) lines.push(
    'RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*',
    ...(facts.prismaGenerate ? ['RUN npx --no-install prisma generate'] : []),
  );
  if (facts.hasBuild) {
    for (const key of PUBLIC_BUILD_ENV) {
      if (options.publicEnv?.[key] !== undefined) lines.push(`ARG ${key}`);
    }
    lines.push(`RUN ${RUN[facts.manager]('build')}`);
  }
  if (options.exposeLegacyPort) {
    const preload = Buffer.from(APP_PORT_PRELOAD).toString('base64');
    lines.push(
      `RUN mkdir -p /opt/aioson && echo '${preload}' | base64 -d > /opt/aioson/app-port.cjs`,
      'ENV NODE_OPTIONS=--require=/opt/aioson/app-port.cjs',
    );
  }
  lines.push(
    'RUN chown -R node:node /app',
    'USER node',
    `CMD ["sh", "-c", "${RUN[facts.manager](facts.startScript ?? 'start')}"]`,
    '',
  );
  return lines.join('\n');
}

export interface BuildAppImageInput {
  slug: string;
  /** The extracted package: the build context. */
  contextDir: string;
  /** Unique per build (`{version}-{operation}`), so a failed build tags nothing in use. */
  tag: string;
  onLog?: (chunk: string) => void;
  timeoutMs?: number;
  repository?: boolean;
  allowNoStart?: boolean;
  embeddedAuth?: boolean;
  publicEnv?: Record<string, string>;
  exposeLegacyPort?: boolean;
}

export interface BuiltAppImage {
  image: string;
  facts: PackageFacts;
  log: string;
}

export class AppImageBuilder {
  constructor(
    private readonly docker: DockerCommandRunner,
    private readonly lock: ImageLock = ImageLock.load(),
  ) {}

  async build(input: BuildAppImageInput): Promise<BuiltAppImage> {
    const facts = readPackageFacts(input.contextDir, input);
    const dockerfile = join(input.contextDir, `.aioson-${randomUUID()}.Dockerfile`);
    const ignoreFile = `${dockerfile}.dockerignore`;
    const image = `${appResourceNames(input.slug).imageRepository}:${input.tag}`;
    let log = '';
    const buildEnv = Object.fromEntries(PUBLIC_BUILD_ENV.flatMap((key) => input.publicEnv?.[key] === undefined ? [] : [[key, input.publicEnv[key]]]));
    try {
      await writeFile(dockerfile, renderAppDockerfile(facts, this.lock.resolve('node', facts.nodeVersion), input), { flag: 'wx' });
      await writeFile(ignoreFile, '.env\n.env.*\n**/.env\n**/.env.*\nnode_modules\n.git\n.aioson-*.Dockerfile*\n', { flag: 'wx' });
      await this.docker.run(
        ['build', '--progress', 'plain', '--file', dockerfile, '--label', `aioson.app=${input.slug}`, '--tag', image,
          ...Object.keys(buildEnv).flatMap((key) => ['--build-arg', key]), input.contextDir],
        {
          timeoutMs: input.timeoutMs ?? 20 * 60_000,
          env: { DOCKER_BUILDKIT: '1', ...buildEnv },
          onOutput: (chunk) => {
            if (log.length < 2 * 1024 * 1024) log += chunk;
            input.onLog?.(chunk);
          },
        },
      );
    } catch (err) {
      throw new PackageInvalidError(`the image of the package did not build: ${err instanceof Error ? err.message.slice(-500) : String(err)}`, log);
    } finally {
      await Promise.all([dockerfile, ignoreFile].map((file) => rm(file, { force: true }).catch(() => undefined)));
    }
    return { image, facts, log };
  }
}
