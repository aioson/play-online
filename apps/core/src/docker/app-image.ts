import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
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
}

export class PackageInvalidError extends Error {
  constructor(message: string, readonly buildLog = '') {
    super(message);
    this.name = 'PackageInvalidError';
  }
}

/** What the package says of itself; `PackageInvalidError` when it says too little. */
export function readPackageFacts(dir: string): PackageFacts {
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
  if (!manager) throw new PackageInvalidError('the package has no lockfile (package-lock.json, pnpm-lock.yaml or yarn.lock)');
  const scripts = pkg.scripts ?? {};
  const nodeVersion = ImageLock.pickVersion('node', pkg.engines?.node?.match(/\d+/)?.[0] ?? null);
  if (!nodeVersion) throw new PackageInvalidError(`the package asks for Node ${pkg.engines?.node}, which this VPS does not offer`);
  if (!scripts['start']) throw new PackageInvalidError('the package has no start script');
  return {
    manager,
    nodeVersion,
    hasBuild: Boolean(scripts['build']),
    hasPrisma: existsSync(join(dir, 'prisma', 'schema.prisma')),
    prismaGenerate: /^\s*generator\s+\w+\s*\{/m.test(readIfExists(join(dir, 'prisma', 'schema.prisma'))),
    hasStart: true,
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
export function renderAppDockerfile(facts: PackageFacts, baseImage: string): string {
  const lines = [
    '# Written by the Play Online from the package (play-desktop-vps-bridge).',
    `FROM ${baseImage}`,
    // Corepack fetches pnpm and yarn without asking (a build has no one to answer).
    'ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false COREPACK_ENABLE_DOWNLOAD_PROMPT=0',
    'WORKDIR /app',
    'COPY . .',
    // `NODE_ENV=production` would skip the dev dependencies a build needs.
    `RUN NODE_ENV=development ${INSTALL[facts.manager]}`,
  ];
  // Prisma's engines link against OpenSSL, which the slim image leaves out.
  if (facts.hasPrisma) lines.push(
    'RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*',
    ...(facts.prismaGenerate ? ['RUN npx --no-install prisma generate'] : []),
  );
  if (facts.hasBuild) lines.push(`RUN ${RUN[facts.manager]('build')}`);
  lines.push(
    'RUN chown -R node:node /app',
    'USER node',
    `CMD ["sh", "-c", "${RUN[facts.manager]('start')}"]`,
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
    const facts = readPackageFacts(input.contextDir);
    const dockerfile = join(input.contextDir, '.aioson-play.Dockerfile');
    await writeFile(dockerfile, renderAppDockerfile(facts, this.lock.resolve('node', facts.nodeVersion)), 'utf8');
    await writeFile(join(input.contextDir, '.dockerignore'), '.env\n.env.*\nnode_modules\n.git\n', 'utf8');
    const image = `${appResourceNames(input.slug).imageRepository}:${input.tag}`;
    let log = '';
    try {
      await this.docker.run(
        ['build', '--progress', 'plain', '--file', dockerfile, '--label', `aioson.app=${input.slug}`, '--tag', image, input.contextDir],
        {
          timeoutMs: input.timeoutMs ?? 20 * 60_000,
          env: { DOCKER_BUILDKIT: '1' },
          onOutput: (chunk) => {
            if (log.length < 2 * 1024 * 1024) log += chunk;
            input.onLog?.(chunk);
          },
        },
      );
    } catch (err) {
      throw new PackageInvalidError(`the image of the package did not build: ${err instanceof Error ? err.message.slice(-500) : String(err)}`, log);
    }
    return { image, facts, log };
  }
}
