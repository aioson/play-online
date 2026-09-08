// AIOSON Play Online — shared base of every `play-hosting` command.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09, AC-cloud-15).
//
// The CLI is a second composition root over the same services `api/server-boot.ts`
// boots, and driving the provisioner directly rather than the hosting API is the
// point of it. RULE-cloud-07 says the hosting mode sits outside everybody's
// serving path: an operator has to be able to suspend, resume, remove and
// reconcile while the API is down, and a CLI that spoke HTTP to `hosting-api`
// would stop working in exactly the situation it exists for.
//
// Everything below is lazy. `play-hosting --help`, and `tenant-remove` without
// `--confirm`, never open a database connection, never read an `.env` and never
// look for a Docker socket — a command that refuses to act must not be able to
// fail on configuration first.
//
// Where the configuration comes from: inside the release image the operator runs
// `docker compose exec hosting-api play-hosting …`, and `docker/hosting/docker-compose.yml`
// has already put every `HOSTING_*` variable in that container's environment, so
// no flag is needed. `--env-file` is the escape hatch for running the CLI from
// somewhere else, and `process.env` still wins over the file (`loadHostingConfigFromFile`).
//
// The generated Prisma client is imported by relative path for the same reason
// `api/server-boot.ts` does it: the client is generated into a workspace-local
// directory, and the `.prisma/hosting-client` specifier only resolves under
// CommonJS while this package is ESM.

import { DockerClient, caddy } from '@aioson-play-online/core';
import type { DockerCommandRunner } from '@aioson-play-online/core';
import { Command, Flags } from '@oclif/core';

import { PrismaClient } from '../../node_modules/.prisma/hosting-client/index.js';
import { HttpAiosonComClient } from '../aioson-com-client.js';
import {
  HostingConfigError,
  loadHostingConfig,
  loadHostingConfigFromFile,
  type HostingConfig,
} from '../config.js';
import { EdgeRouter, tenantSubdomainHost } from '../edge/routes.js';
import {
  HttpTenantProbe,
  TenantProvisioner,
  type HostingLogger,
  type TenantProbeLike,
} from '../provisioner.js';
import { TenantReconciler } from '../reconciler.js';
import {
  PrismaTenantDirectory,
  type TenantHostKind,
  type TenantRecord,
  type TenantStatus,
} from '../tenant-directory.js';

/** Caddy server name in `docker/hosting/edge.json`. Routes are published to it. */
export const EDGE_SERVER_NAME = 'srv0';

/**
 * `tenants.account_id` is `VarChar(64)`. The CLI checks the length itself so an
 * operator reads which flag to pass instead of a driver-level string truncation.
 */
export const ACCOUNT_ID_MAX_LENGTH = 64;

/** Everything a command may need, wired exactly as `api/server-boot.ts` wires it. */
export interface HostingServices {
  config: HostingConfig;
  prisma: PrismaClient;
  directory: PrismaTenantDirectory;
  docker: DockerCommandRunner;
  probe: TenantProbeLike;
  edge: EdgeRouter;
  provisioner: TenantProvisioner;
  reconciler: TenantReconciler;
}

/** The shape `BaseCommand.baseFlags` parses into. */
export interface BaseFlagValues {
  'env-file'?: string | undefined;
  json: boolean;
}

/**
 * The Docker CLI the hosting mode drives the daemon with — the same variable
 * `api/server-boot.ts` reads, because inside the release image the CLI and the
 * API are the same container and the binary is the one the compose file mounted.
 */
function dockerBinary(): string {
  const configured = process.env.HOSTING_DOCKER_BIN?.trim();
  return configured && configured.length > 0 ? configured : 'docker';
}

export abstract class BaseCommand extends Command {
  static override readonly baseFlags = {
    'env-file': Flags.string({
      description:
        'read the operator configuration from this .env instead of the environment (process.env still wins)',
      required: false,
      env: 'HOSTING_ENV_FILE',
    }),
    json: Flags.boolean({
      description: 'emit JSON output instead of human-readable',
      default: false,
    }),
  };

  private services: HostingServices | null = null;

  /**
   * One operator's configuration.
   *
   * A bad `.env` dies here with the list of variables to fix and exit code 2 —
   * the same contract the API boot has (AC-cloud-12), so an operator who
   * mistyped `HOSTING_BASE_DOMAIN` reads the variable name from whichever of the
   * two they happened to run.
   */
  protected loadConfig(flags: BaseFlagValues): HostingConfig {
    try {
      const envFile = flags['env-file'];
      return envFile ? loadHostingConfigFromFile(envFile) : loadHostingConfig(process.env);
    } catch (error) {
      if (error instanceof HostingConfigError) this.error(error.message, { exit: 2 });
      throw error;
    }
  }

  /** Built once per command run, and only when a command actually asks. */
  protected async getServices(flags: BaseFlagValues): Promise<HostingServices> {
    if (this.services) return this.services;

    const config = this.loadConfig(flags);
    const logger = this.makeLogger(flags.json);

    const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
    const directory = new PrismaTenantDirectory(prisma);
    const docker = new DockerClient(dockerBinary());
    const probe = new HttpTenantProbe();
    const edge = new EdgeRouter({
      admin: new caddy.HttpCaddyAdminClient({
        baseURL: config.edgeAdminUrl,
        defaultServer: EDGE_SERVER_NAME,
      }),
      baseDomain: config.baseDomain,
      server: EDGE_SERVER_NAME,
    });

    this.services = {
      config,
      prisma,
      directory,
      docker,
      probe,
      edge,
      provisioner: new TenantProvisioner({
        config,
        directory,
        docker,
        edge,
        aiosonCom: new HttpAiosonComClient({ baseURL: config.aiosonComUrl }),
        probe,
        logger,
      }),
      reconciler: new TenantReconciler({ config, directory, docker, edge, probe, logger }),
    };
    return this.services;
  }

  /**
   * Every row of the directory, in slug order — not only the live ones.
   *
   * `TenantDirectoryLike.listActive()` is the reconciler's read and answers
   * `active` alone; `tenant-list` exists to show the operator a suspended Play
   * and a `failed` one with its reason, which is where AC-cloud-15 is observed.
   * The query lives here rather than in the command so the command stays a
   * formatter with no persistence in it.
   */
  protected async listTenants(services: HostingServices): Promise<TenantRecord[]> {
    const rows = await services.prisma.tenant.findMany({
      include: { hosts: true },
      orderBy: { slug: 'asc' },
    });
    return rows.map((row) => ({
      ...row,
      status: row.status as TenantStatus,
      hosts: row.hosts.map((host) => ({
        hostname: host.hostname,
        kind: host.kind as TenantHostKind,
      })),
    }));
  }

  /**
   * The provisioner's progress, live in the operator's terminal — provisioning
   * takes minutes and a suspension waits for an install to finish, so silence
   * would read as a hang.
   *
   * Progress goes to stderr under `--json` so the payload on stdout stays a
   * single parsable document.
   */
  protected makeLogger(json: boolean): HostingLogger {
    const info = json
      ? (message: string) => void process.stderr.write(`  ${message}\n`)
      : (message: string) => this.log(`  ${message}`);
    return {
      info,
      warn: (message) => void process.stderr.write(`  ! ${message}\n`),
      error: (message) => void process.stderr.write(`  ✖ ${message}\n`),
    };
  }

  /** Print as JSON when `--json`, otherwise the caller's lines. */
  protected output(json: boolean, jsonPayload: unknown, prettyLines: string[]): void {
    if (json) {
      this.log(JSON.stringify(jsonPayload, replaceBigInt, 2));
      return;
    }
    for (const line of prettyLines) this.log(line);
  }

  override async finally(err: Error | undefined): Promise<void> {
    if (this.services) {
      await this.services.prisma.$disconnect().catch(() => undefined);
      this.services = null;
    }
    await super.finally(err);
  }
}

/** `tenants.id` is a BigInt, and `JSON.stringify` refuses to serialize one. */
function replaceBigInt(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}

/**
 * The tenant's hostnames with the address the customer was given first, then
 * everything else in a stable order.
 *
 * `kind` cannot carry that order: the reconciler files every host inside the
 * tenant's own address space as `subdomain`, so after one app install
 * `app.<slug>.<base>` is a `subdomain` too, and the row order the database
 * happens to return would decide which hostname an operator reads as "the
 * address". `<slug>.<base>` is computed, so it is always the one on top.
 */
export function tenantHostnames(tenant: TenantRecord, baseDomain: string): string[] {
  const address = tenantSubdomainHost(tenant.slug, baseDomain);
  const others = tenant.hosts
    .map((host) => host.hostname)
    .filter((hostname) => hostname !== address)
    .sort();
  return tenant.hosts.some((host) => host.hostname === address) ? [address, ...others] : others;
}
