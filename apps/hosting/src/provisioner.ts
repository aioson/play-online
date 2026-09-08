// AIOSON Play Online — "Criar meu Play", end to end.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09, AC-cloud-15).
//
// One customer, one instance: its own database, its own processes, its own
// `aioson_play_id` (RULE-cloud-05). Nothing here is a tenant-aware fork of the
// product — the container this file starts is the release image, unmodified,
// configured through the environment contract of IF-cloud-07 and nothing else.
// That is the entire coupling between the hosting mode and an instance
// (RULE-cloud-03), and it is what keeps a hosted Play exportable to a VPS and a
// VPS importable here (RULE-cloud-08).
//
// Three properties this file exists to guarantee:
//
//   - **Idempotent per account** (RULE-cloud-12, BR-cloud-16). A second "Criar
//     meu Play" finds the Play the account already has. The directory enforces
//     it with a UNIQUE constraint, so two simultaneous clicks cannot both win;
//     this file simply never starts a pipeline for a `created: false`.
//
//   - **No phantom instance** (BR-cloud-11). Every step that creates something
//     pushes its undo onto a `RollbackStack` before the next step runs. A
//     failure anywhere unwinds everything that was built and leaves the row
//     `failed` with the reason a human can read — not a half-built instance and
//     not a silently vanished request.
//
//   - **No partial state on suspend** (BR-cloud-17). Suspending takes the
//     customer's routes down first, so no new install can start, then waits for
//     the instance's own health probe to report `busy: false` before stopping
//     anything. An install that was already running finishes or rolls back
//     through the pipeline it was already in.
//
// What this file deliberately does *not* do: reach into a tenant's database,
// read its content, or keep a copy of anything that lives inside it. The
// directory holds references; the instance holds the customer.

import { createHash, randomBytes } from 'node:crypto';

import {
  ensureDockerNetwork,
  RollbackStack,
  type DockerCommandRunner,
} from '@aioson-play-online/core';

import type { HostingConfig } from './config.js';
import {
  EdgeRouter,
  tenantContainerName,
  tenantSlugForHost,
  tenantSubdomainHost,
  tenantSubdomainHosts,
} from './edge/routes.js';
import type {
  TenantDirectoryLike,
  TenantHostRecord,
  TenantRecord,
} from './tenant-directory.js';

// ---- Names -----------------------------------------------------------------
//
// Everything a tenant owns in Docker is derived from one root — the container
// name the edge dials. Deterministic names are what let `remove` clean up an
// instance whose row lost a reference, and what let the reconciler recognise a
// container without consulting anything.

export function tenantDbContainerName(slug: string): string {
  return `${tenantContainerName(slug)}-db`;
}

/** `/opt/aioson/play-online` — the installation runtime (RULE-cloud-08). */
export function tenantDataVolumeName(slug: string): string {
  return `${tenantContainerName(slug)}-data`;
}

/**
 * `/var/lib/caddy` — certificates and the route autosave of the instance's own
 * Caddy. Separate from the runtime volume because it is separate inside the
 * image, and the directory has no column for it on purpose: the name is
 * derivable from the slug, which is all a reference has to be.
 */
export function tenantCaddyVolumeName(slug: string): string {
  return `${tenantContainerName(slug)}-caddy`;
}

export function tenantDbVolumeName(slug: string): string {
  return `${tenantContainerName(slug)}-db`;
}

/**
 * A network per tenant, joining the instance to its own database and to nothing
 * else. The instance never joins the operator's network: that is where the
 * edge's admin API listens without authentication, and a hosted app that could
 * reach it could rewrite every other tenant's routing and TLS. Instead the edge
 * (and the hosting API, which probes the instance) are attached to the tenant's
 * network — so the operator reaches every tenant and no tenant reaches another,
 * which is what "instância isolada" means (RULE-cloud-05, RULE-cloud-07).
 */
export function tenantNetworkName(slug: string): string {
  return `${tenantContainerName(slug)}-net`;
}

/** The label the reconciler finds a tenant instance by. */
export const TENANT_LABEL = 'aioson.tenant';

/** The label on a tenant's database container — a different key on purpose, so
 * `docker ps --filter label=aioson.tenant` returns one container per tenant. */
export const TENANT_DB_LABEL = 'aioson.tenant.db';

/** Port the panel listens on inside the release image. */
export const TENANT_PANEL_PORT = 3003;

export const TENANT_DB_IMAGE = 'mariadb:11';
const TENANT_DB_NAME = 'play_online';
const TENANT_DB_USER = 'play';

/** Only the catalog channel: a hosted Play has no Git deploy (RULE-cloud-04). */
const HOSTED_CHANNELS = 'catalog';

/** Names under the base domain that belong to the operator, not to a customer. */
const RESERVED_SLUGS = [
  'admin',
  'api',
  'edge',
  'hosting',
  'mail',
  'ns1',
  'ns2',
  'play',
  'status',
  'www',
];

// ---- Health probe ----------------------------------------------------------

/** The body of `GET /api/health` on an instance (IF-cloud-05 via IF-cloud-08). */
export interface TenantHealth {
  version: string;
  aiosonPlayId: string | null;
  /** True while an app install is in flight — the suspend gate of BR-cloud-17. */
  busy: boolean;
  components: Record<string, string>;
  hostnames: string[];
}

export type TenantProbeResult =
  | { ok: true; health: TenantHealth }
  | {
      ok: false;
      /** `unauthorized` — the instance rejected the probe token we hold. */
      reason: 'unreachable' | 'unauthorized' | 'unavailable';
      errorMessage: string;
    };

export interface TenantProbeInput {
  host: string;
  port?: number;
  token: string;
  timeoutMs?: number;
}

export interface TenantProbeLike {
  health(input: TenantProbeInput): Promise<TenantProbeResult>;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * Reads an instance's health straight from the panel port on the shared Docker
 * network, not through the edge and not through the instance's own Caddy: the
 * probe has to answer while the instance is still publishing its routes, and it
 * is the only thing that tells the provisioner whether the instance finished
 * registering itself at aioson.com.
 */
export class HttpTenantProbe implements TenantProbeLike {
  private readonly doFetch: FetchLike;

  constructor(options: { fetch?: FetchLike } = {}) {
    this.doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async health(input: TenantProbeInput): Promise<TenantProbeResult> {
    const url = `http://${input.host}:${input.port ?? TENANT_PANEL_PORT}/api/health`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 10_000);

    let response: Response;
    try {
      response = await this.doFetch(url, {
        headers: { authorization: `Bearer ${input.token}`, accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (error) {
      return { ok: false, reason: 'unreachable', errorMessage: describe(error) };
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401) {
      return {
        ok: false,
        reason: 'unauthorized',
        errorMessage: 'the instance rejected the probe token',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        reason: 'unavailable',
        errorMessage: `the health probe answered HTTP ${response.status}`,
      };
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (error) {
      return { ok: false, reason: 'unavailable', errorMessage: describe(error) };
    }

    const health = toHealth(parsed);
    return health
      ? { ok: true, health }
      : { ok: false, reason: 'unavailable', errorMessage: 'the health probe answered a body this version cannot read' };
  }
}

function toHealth(raw: unknown): TenantHealth | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const body = raw as Record<string, unknown>;
  if (typeof body.version !== 'string') return null;

  const hostnames = Array.isArray(body.hostnames)
    ? body.hostnames.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const components =
    typeof body.components === 'object' && body.components !== null
      ? (body.components as Record<string, string>)
      : {};

  return {
    version: body.version,
    aiosonPlayId: typeof body.aiosonPlayId === 'string' ? body.aiosonPlayId : null,
    // Anything other than an explicit `false` counts as busy: "unknown" must
    // never read as "safe to stop" (BR-cloud-17).
    busy: body.busy !== false,
    components,
    hostnames,
  };
}

// ---- Results ---------------------------------------------------------------

export type ProvisionFailureReason =
  | 'slug_unavailable'
  | 'aioson_com'
  | 'docker'
  | 'health_timeout'
  | 'edge'
  /**
   * The account has a `failed` row that still carries the references of a Play
   * that once ran, so its database and files are still on the host. Creating
   * over it would discard them, and AC-cloud-15 gives that decision to an
   * operator typing the slug — never to a "Criar meu Play" button.
   */
  | 'needs_removal';

export type ProvisionResult =
  | { ok: true; created: boolean; tenant: TenantRecord; url: string }
  | {
      ok: false;
      reason: ProvisionFailureReason;
      message: string;
      /** The `failed` row, so the caller can show `lastError` (IF-cloud-09). */
      tenant: TenantRecord | null;
      url: string | null;
    };

export type LifecycleFailureReason =
  | 'not_found'
  | 'invalid_state'
  | 'busy'
  | 'confirm_mismatch'
  | 'docker'
  | 'edge';

export type LifecycleResult =
  | { ok: true; tenant: TenantRecord | null }
  | { ok: false; reason: LifecycleFailureReason; message: string; tenant: TenantRecord | null };

export interface CreateTenantInput {
  accountId: string;
  accountEmail: string;
  /** Workspace the customer picked at aioson.com, when they picked one. */
  projectId?: string;
}

export interface SuspendTenantInput {
  slug: string;
  reason: string;
  /**
   * Stop without a confirmed idle instance. Off by default: BR-cloud-17 is a
   * promise that a suspension never interrupts an install. The escape hatch
   * exists for an instance whose probe stopped answering entirely, where waiting
   * would mean never being able to suspend it.
   */
  force?: boolean;
}

export interface RemoveTenantInput {
  slug: string;
  /** Must equal the slug, typed by the operator. Anything else is a no-op. */
  confirm: string;
}

// ---- Dependencies ----------------------------------------------------------

export interface HostingLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface AiosonComClientLike {
  issueProvisioningToken(
    operatorBearer: string,
    input: { customerEmail: string; projectId?: string; ttlMinutes?: number },
  ): Promise<
    | { ok: true; token: string; expiresAt: Date }
    | { ok: false; reason: string; errorMessage: string }
  >;
}

export interface TenantProvisionerDeps {
  config: HostingConfig;
  directory: TenantDirectoryLike;
  docker: DockerCommandRunner;
  edge: EdgeRouter;
  aiosonCom: AiosonComClientLike;
  probe: TenantProbeLike;
  logger?: HostingLogger;
  /** Injectable for tests; defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  randomSecret?: (bytes: number) => string;
  /** How long a fresh instance has to answer its probe and register. */
  healthTimeoutMs?: number;
  /** How long a suspension waits for `busy: false` (BR-cloud-17). */
  busyTimeoutMs?: number;
  pollIntervalMs?: number;
}

const DEFAULT_HEALTH_TIMEOUT_MS = 10 * 60_000;
const DEFAULT_BUSY_TIMEOUT_MS = 10 * 60_000;
const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DOCKER_TIMEOUT_MS = 60_000;

// ---- The provisioner -------------------------------------------------------

export class TenantProvisioner {
  private readonly config: HostingConfig;
  private readonly directory: TenantDirectoryLike;
  private readonly docker: DockerCommandRunner;
  private readonly edge: EdgeRouter;
  private readonly aiosonCom: AiosonComClientLike;
  private readonly probe: TenantProbeLike;
  private readonly logger: HostingLogger;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly randomSecret: (bytes: number) => string;
  private readonly healthTimeoutMs: number;
  private readonly busyTimeoutMs: number;
  private readonly pollIntervalMs: number;

  constructor(deps: TenantProvisionerDeps) {
    this.config = deps.config;
    this.directory = deps.directory;
    this.docker = deps.docker;
    this.edge = deps.edge;
    this.aiosonCom = deps.aiosonCom;
    this.probe = deps.probe;
    this.logger = deps.logger ?? SILENT_LOGGER;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = deps.now ?? (() => Date.now());
    this.randomSecret = deps.randomSecret ?? ((bytes) => randomBytes(bytes).toString('base64url'));
    this.healthTimeoutMs = deps.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
    this.busyTimeoutMs = deps.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
    this.pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  }

  /**
   * "Criar meu Play" (AC-cloud-09).
   *
   * Returns the account's existing Play untouched when there is one
   * (BR-cloud-16) — including one that is still provisioning, suspended, or on
   * its way out. The single exception is a row left `failed` by a provisioning
   * run that never finished: that is not a Play, it is the record of a Play that
   * never came up, and refusing to try again would mean one transient aioson.com
   * outage costs the account its Play forever. Its leftovers are cleaned up and
   * the pipeline runs from the top.
   *
   * "Never came up" is decided by the references, not by the status. `failed` is
   * also where the reconciler parks a Play whose container disappeared from the
   * host — and that row still points at the volumes holding the customer's
   * database and files. Only `markActive` ever writes those columns, so a
   * `failed` row that carries them is a Play that ran, and clearing it here
   * would discard a customer's data from a button they pressed themselves.
   * AC-cloud-15 gives that to an operator typing the slug at
   * `play-hosting tenant-remove`, so this call refuses instead.
   */
  async create(input: CreateTenantInput): Promise<ProvisionResult> {
    const existing = await this.directory.findByAccount(input.accountId);
    if (existing && existing.status !== 'failed') {
      return { ok: true, created: false, tenant: existing, url: this.edge.tenantUrl(existing.slug) };
    }
    if (existing && hasInstanceReferences(existing)) {
      return {
        ok: false,
        reason: 'needs_removal',
        message: `the Play ${existing.slug} failed after it had already been provisioned, and its database and files are still on the host; an operator has to run 'play-hosting tenant-remove --confirm=${existing.slug}' before a new one can be created for this account`,
        tenant: existing,
        url: null,
      };
    }
    if (existing) {
      this.logger.warn(
        `tenant ${existing.slug} is in 'failed' — clearing its leftovers before provisioning again`,
      );
      try {
        await this.edge.removeTenant(existing.slug);
        await this.destroyResources(existing.slug);
        await this.directory.remove(existing.id);
      } catch (error) {
        return {
          ok: false,
          reason: 'docker',
          message: `could not clear the failed Play ${existing.slug} before retrying: ${describe(error)}`,
          tenant: existing,
          url: null,
        };
      }
    }

    const slug = await this.allocateSlug(input.accountEmail);
    if (!slug) {
      return {
        ok: false,
        reason: 'slug_unavailable',
        message: `could not derive a free address from ${input.accountEmail} under ${this.config.baseDomain}`,
        tenant: null,
        url: null,
      };
    }

    const probeToken = this.randomSecret(32);
    const internalSecret = this.randomSecret(32);
    const dbPassword = this.randomSecret(24);
    const dbRootPassword = this.randomSecret(24);

    // The slug was free a moment ago; a simultaneous "Criar meu Play" from a
    // second account with the same e-mail local part can have taken it since.
    // The directory raises for that, and IF-cloud-09 answers a provisioning
    // failure with a reason on the row — never with a rejected promise the
    // hosting API would have to turn into a 500.
    let allocated: { tenant: TenantRecord; created: boolean };
    try {
      allocated = await this.directory.createProvisioning({
        accountId: input.accountId,
        accountEmail: input.accountEmail,
        slug,
        probeTokenHash: sha256(probeToken),
        hosts: tenantSubdomainHosts(slug, this.config.baseDomain),
      });
    } catch (error) {
      return {
        ok: false,
        reason: 'slug_unavailable',
        message: `the address ${tenantSubdomainHost(slug, this.config.baseDomain)} was taken while this Play was being created: ${describe(error)}`,
        tenant: null,
        url: null,
      };
    }
    const { tenant, created } = allocated;
    if (!created) {
      // Somebody won the race between `findByAccount` above and this call.
      return { ok: true, created: false, tenant, url: this.edge.tenantUrl(tenant.slug) };
    }

    const stack = new RollbackStack();
    try {
      const record = await this.runCreatePipeline({
        stack,
        slug,
        input,
        probeToken,
        internalSecret,
        dbPassword,
        dbRootPassword,
        tenantId: tenant.id,
      });
      stack.commit();
      this.logger.info(`tenant ${slug} is active at ${this.edge.tenantUrl(slug)}`);
      return { ok: true, created: true, tenant: record, url: this.edge.tenantUrl(slug) };
    } catch (error) {
      const failure = error instanceof ProvisionStepError ? error : null;
      const message = failure ? failure.message : describe(error);
      this.logger.error(`provisioning ${slug} failed: ${message}`);

      // Everything that was built comes down before the row is parked. What is
      // left afterwards is a row saying what went wrong and nothing else —
      // no container, no volume, no route (BR-cloud-11).
      const rollback = await stack.rollback();
      for (const failed of rollback.errors) {
        this.logger.warn(`rollback step '${failed.name}' failed: ${describe(failed.error)}`);
      }

      const parked = await this.directory
        .markFailed(tenant.id, message)
        .catch(() => null);
      return {
        ok: false,
        reason: failure?.reason ?? 'docker',
        message,
        tenant: parked,
        url: null,
      };
    }
  }

  /**
   * Suspend (AC-cloud-15, BR-cloud-17).
   *
   * The order is the promise: the block page goes up and the live routes come
   * down *before* anything waits, so no new install can be started from a panel
   * the customer can no longer reach; then the instance's own probe has to say
   * `busy: false` before the container is stopped. A timeout restores the
   * routes — a suspension that could not happen safely simply did not happen.
   */
  async suspend(input: SuspendTenantInput): Promise<LifecycleResult> {
    const tenant = await this.directory.findBySlug(input.slug);
    if (!tenant) return notFound(input.slug);
    if (tenant.status === 'suspended') return { ok: true, tenant };
    if (tenant.status !== 'active') {
      return {
        ok: false,
        reason: 'invalid_state',
        message: `tenant ${tenant.slug} is '${tenant.status}' — only an active Play can be suspended`,
        tenant,
      };
    }

    const reason = input.reason.trim();
    const customHosts = customHostsOf(tenant);
    const stack = new RollbackStack();

    try {
      await this.edge.blockTenant({ slug: tenant.slug, customHosts });
      stack.push('restore edge routes', async () => {
        await this.edge.unblockTenant({ slug: tenant.slug, customHosts });
      });

      if (!input.force) {
        const idle = await this.waitUntilIdle(tenant);
        if (!idle.ok) {
          await this.reportRollback(await stack.rollback());
          return { ok: false, reason: 'busy', message: idle.message, tenant };
        }
      }

      await this.stopContainer(tenant.containerRef ?? tenantContainerName(tenant.slug));
      stack.commit();

      const suspended = await this.directory.markSuspended(tenant.id, reason);
      this.logger.info(`tenant ${tenant.slug} suspended: ${reason || '(no reason given)'}`);
      return { ok: true, tenant: suspended };
    } catch (error) {
      await this.reportRollback(await stack.rollback());
      return { ok: false, reason: 'docker', message: describe(error), tenant };
    }
  }

  /** Resume: the container comes back, then the routes (AC-cloud-15). */
  async resume(slug: string): Promise<LifecycleResult> {
    const tenant = await this.directory.findBySlug(slug);
    if (!tenant) return notFound(slug);
    if (tenant.status === 'active') return { ok: true, tenant };
    if (tenant.status !== 'suspended') {
      return {
        ok: false,
        reason: 'invalid_state',
        message: `tenant ${tenant.slug} is '${tenant.status}' — only a suspended Play can be resumed`,
        tenant,
      };
    }

    const stack = new RollbackStack();
    try {
      await this.startContainer(tenant.dbContainerRef ?? tenantDbContainerName(tenant.slug));
      const container = tenant.containerRef ?? tenantContainerName(tenant.slug);
      await this.startContainer(container);
      stack.push('stop the instance again', async () => {
        await this.stopContainer(container);
      });

      await this.edge.unblockTenant({ slug: tenant.slug, customHosts: customHostsOf(tenant) });
      stack.commit();

      const resumed = await this.directory.markActive(tenant.id);
      this.logger.info(`tenant ${tenant.slug} resumed`);
      return { ok: true, tenant: resumed };
    } catch (error) {
      await this.reportRollback(await stack.rollback());
      return { ok: false, reason: 'docker', message: describe(error), tenant };
    }
  }

  /**
   * Remove (AC-cloud-15).
   *
   * `confirm` has to be the slug, typed. Anything else and nothing happens at
   * all — no route touched, no container stopped, no row changed. The data is
   * discarded only after that, because it is discarded for good: the volumes go
   * with the instance and the hosting mode keeps no copy of them (RULE-cloud-08).
   */
  async remove(input: RemoveTenantInput): Promise<LifecycleResult> {
    const tenant = await this.directory.findBySlug(input.slug);
    if (!tenant) return notFound(input.slug);

    if (input.confirm !== tenant.slug) {
      return {
        ok: false,
        reason: 'confirm_mismatch',
        message: `removal of ${tenant.slug} discards its database and files; type the slug to confirm`,
        tenant,
      };
    }

    await this.directory.markRemoving(tenant.id);
    try {
      await this.edge.removeTenant(tenant.slug);
      await this.destroyResources(tenant.slug);
      await this.directory.remove(tenant.id);
      this.logger.info(`tenant ${tenant.slug} removed`);
      return { ok: true, tenant: null };
    } catch (error) {
      const message = describe(error);
      this.logger.error(`removing ${tenant.slug} failed: ${message}`);
      // The row keeps its references so the operator can run the removal again.
      const parked = await this.directory.markFailed(tenant.id, message).catch(() => null);
      return { ok: false, reason: 'docker', message, tenant: parked ?? tenant };
    }
  }

  // ---- Pipeline ------------------------------------------------------------

  private async runCreatePipeline(args: {
    stack: RollbackStack;
    slug: string;
    input: CreateTenantInput;
    probeToken: string;
    internalSecret: string;
    dbPassword: string;
    dbRootPassword: string;
    tenantId: bigint;
  }): Promise<TenantRecord> {
    const { stack, slug } = args;
    const container = tenantContainerName(slug);
    const dbContainer = tenantDbContainerName(slug);
    const dataVolume = tenantDataVolumeName(slug);
    const caddyVolume = tenantCaddyVolumeName(slug);
    const dbVolume = tenantDbVolumeName(slug);
    const network = tenantNetworkName(slug);

    // 1. The provisioning token, in the customer's name. Asked for first
    //    because it is the only step whose failure is somebody else's — an
    //    account that does not exist at aioson.com should cost zero containers.
    const issued = await this.aiosonCom.issueProvisioningToken(this.config.operatorBearer, {
      customerEmail: args.input.accountEmail,
      ...(args.input.projectId ? { projectId: args.input.projectId } : {}),
    });
    if (!issued.ok) {
      throw new ProvisionStepError('aioson_com', issued.errorMessage);
    }

    // 2. The tenant's own network. The operator's network is never touched
    //    from here: nothing of the tenant ever joins it.
    const tenantNetwork = await this.ensureNetwork(network);
    if (tenantNetwork.created) {
      stack.push(`remove network ${network}`, () => this.removeNetwork(network));
    }

    // 3. The database: its volume, then its container, on the tenant network
    //    only — no other tenant can even resolve its name.
    await this.createVolume(dbVolume);
    stack.push(`remove volume ${dbVolume}`, () => this.removeVolume(dbVolume));

    await this.runDocker([
      'run', '-d',
      '--name', dbContainer,
      '--restart', 'unless-stopped',
      '--network', network,
      '--label', `${TENANT_DB_LABEL}=${slug}`,
      '-e', `MARIADB_ROOT_PASSWORD=${args.dbRootPassword}`,
      '-e', `MARIADB_DATABASE=${TENANT_DB_NAME}`,
      '-e', `MARIADB_USER=${TENANT_DB_USER}`,
      '-e', `MARIADB_PASSWORD=${args.dbPassword}`,
      '-v', `${dbVolume}:/var/lib/mysql`,
      TENANT_DB_IMAGE,
    ]);
    stack.push(`remove container ${dbContainer}`, () => this.removeContainer(dbContainer));

    // 4. The instance: the two volumes that hold everything a customer owns,
    //    then the release image itself.
    await this.createVolume(dataVolume);
    stack.push(`remove volume ${dataVolume}`, () => this.removeVolume(dataVolume));
    await this.createVolume(caddyVolume);
    stack.push(`remove volume ${caddyVolume}`, () => this.removeVolume(caddyVolume));

    await this.runDocker([
      'run', '-d',
      '--name', container,
      '--restart', 'unless-stopped',
      '--network', network,
      '--label', `${TENANT_LABEL}=${slug}`,
      ...this.instanceEnvArgs({
        slug,
        dbContainer,
        dbPassword: args.dbPassword,
        internalSecret: args.internalSecret,
        probeToken: args.probeToken,
        provisionToken: issued.token,
      }),
      '-v', `${dataVolume}:/opt/aioson/play-online`,
      '-v', `${caddyVolume}:/var/lib/caddy`,
      this.config.releaseImage,
    ]);
    stack.push(`remove container ${container}`, () => this.removeContainer(container));

    // 5. Reachability without exposure. The edge and this API are attached to
    //    the tenant's network so they can dial the instance; the instance joins
    //    only the extra networks the operator listed (the simulation's, to
    //    reach the simulated aioson.com) — never the operator's own. Each
    //    attachment is undone before the network is removed, because Docker
    //    refuses to remove a network that still has endpoints.
    for (const extra of this.config.tenantNetworks) {
      await this.connectNetwork(extra, container);
    }
    for (const member of this.tenantNetworkMembers()) {
      await this.connectNetwork(network, member);
      stack.push(`detach ${member} from ${network}`, () => this.disconnectNetwork(network, member));
    }

    // 6. Wait for the instance to answer for itself — and to say it registered
    //    at aioson.com. A Play whose customer cannot log in is not provisioned.
    const health = await this.waitForHealth(container, args.probeToken);

    // 7. Routes last: the address only starts answering once there is something
    //    behind it. The undo is registered *before* the publish, because a
    //    tenant is more than one route and the edge can accept the first and
    //    refuse the second — leaving half an address published is the one kind
    //    of phantom the rest of this pipeline is built to prevent.
    stack.push('remove edge routes', async () => {
      await this.edge.removeTenant(slug);
    });
    try {
      await this.edge.publishTenant({ slug });
    } catch (error) {
      throw new ProvisionStepError('edge', describe(error));
    }

    return this.directory.markActive(args.tenantId, {
      aiosonPlayId: health.aiosonPlayId,
      containerRef: container,
      dbContainerRef: dbContainer,
      dataVolume,
      dbVolume,
    });
  }

  /**
   * The environment an instance is born with (IF-cloud-07). Every value here is
   * a knob the release image already reads on a self-hosted VPS — the hosting
   * mode configures the product, it does not extend it (RULE-cloud-03).
   */
  private instanceEnvArgs(args: {
    slug: string;
    dbContainer: string;
    dbPassword: string;
    internalSecret: string;
    probeToken: string;
    provisionToken: string;
  }): string[] {
    const env: Record<string, string> = {
      DATABASE_URL: `mysql://${TENANT_DB_USER}:${args.dbPassword}@${args.dbContainer}:3306/${TENANT_DB_NAME}`,
      // The instance publishes its panel, portal and app routes under this
      // domain, exactly as `install.sh` would on a VPS.
      PLAY_DOMAIN: tenantSubdomainHost(args.slug, this.config.baseDomain),
      PLAY_CHANNELS: HOSTED_CHANNELS,
      // Turns the instance's TLS to the internal issuer and its redirects off:
      // the edge terminates TLS, and it is also the CNAME target the panel shows
      // a customer connecting their own domain (AC-cloud-07, AC-cloud-11).
      PLAY_EDGE_TARGET: this.config.edgeTarget,
      PLAY_FREE_APP_QUOTA: String(this.config.freeAppQuota),
      PLAY_PROVISION_TOKEN: args.provisionToken,
      PLAY_PROBE_TOKEN: args.probeToken,
      INTERNAL_API_SECRET: args.internalSecret,
      AIOSON_COM_URL: this.config.aiosonComUrl,
    };
    // The release image ships no aioson-auth of its own, and the Catálogo wizard
    // binds an app to the Auth before installing it — so without these a hosted
    // customer cannot install the FREE app AC-cloud-10 asks for. The entrypoint
    // reads both and skips them when unset, exactly as a VPS does, which is why
    // they are injected only when the operator configured them.
    if (this.config.tenantAuthUrl) env.AIOSON_AUTH_URL = this.config.tenantAuthUrl;
    if (this.config.tenantAuthInternalUrl) {
      env.AIOSON_AUTH_INTERNAL_URL = this.config.tenantAuthInternalUrl;
    }
    return Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
  }

  private async waitForHealth(container: string, token: string): Promise<TenantHealth> {
    const deadline = this.now() + this.healthTimeoutMs;
    let answered = false;
    let last = 'the instance never answered its health probe';

    while (this.now() < deadline) {
      const result = await this.probe.health({ host: container, token });
      if (result.ok) {
        answered = true;
        if (result.health.aiosonPlayId) return result.health;
        last =
          'the instance came up but never registered at aioson.com — its provisioning token was refused or already spent';
      } else {
        if (result.reason === 'unauthorized') {
          // Not worth waiting out: the token this run generated is the one that
          // was injected, so a 401 means the instance is not the one we started.
          throw new ProvisionStepError('health_timeout', result.errorMessage);
        }
        if (!answered) last = `the instance never answered its health probe (${result.errorMessage})`;
      }
      await this.sleep(this.pollIntervalMs);
    }

    throw new ProvisionStepError('health_timeout', last);
  }

  private async waitUntilIdle(
    tenant: TenantRecord,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const token = await this.readProbeToken(tenant);
    if (!token) {
      return {
        ok: false,
        message: `cannot read ${tenant.slug}'s health probe token from its container, so an install in flight cannot be ruled out — use --force to stop it anyway`,
      };
    }

    const container = tenant.containerRef ?? tenantContainerName(tenant.slug);
    const deadline = this.now() + this.busyTimeoutMs;
    let last = 'the instance never reported an idle state';

    while (this.now() < deadline) {
      const result = await this.probe.health({ host: container, token });
      if (result.ok && !result.health.busy) return { ok: true };
      last = result.ok
        ? 'an app install is still running on the instance'
        : `the instance did not answer its health probe (${result.errorMessage})`;
      await this.sleep(this.pollIntervalMs);
    }

    return {
      ok: false,
      message: `${last} — the suspension was not applied and the Play is still serving`,
    };
  }

  /**
   * The probe token of a live tenant, read back from the container that carries
   * it. The directory stores only its SHA-256, on purpose: a dump of the
   * operator's database must not hand anyone the key to every customer's health
   * endpoint. The hash is still what decides — a container whose token does not
   * match the row is not the container the row describes.
   */
  private async readProbeToken(tenant: TenantRecord): Promise<string | null> {
    const container = tenant.containerRef ?? tenantContainerName(tenant.slug);
    let env: Record<string, string>;
    try {
      env = await readContainerEnv(this.docker, container);
    } catch (error) {
      this.logger.warn(`could not inspect ${container}: ${describe(error)}`);
      return null;
    }

    const token = env.PLAY_PROBE_TOKEN;
    if (!token) return null;
    if (tenant.probeTokenHash && sha256(token) !== tenant.probeTokenHash) {
      this.logger.warn(
        `the probe token in ${container} does not match the one recorded for ${tenant.slug}`,
      );
      return null;
    }
    return token;
  }

  /**
   * An address for a new customer: the local part of their e-mail, reduced to a
   * DNS label, with a numeric suffix when the plain form is already somebody
   * else's. Two customers named `contato@` on the same operator get
   * `contato.<base>` and `contato-2.<base>`.
   */
  private async allocateSlug(accountEmail: string): Promise<string | null> {
    const base = slugifyEmail(accountEmail);
    const reserved = this.reservedSlugs();
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
      if (reserved.has(candidate)) continue;
      if ((await this.directory.findBySlug(candidate)) === null) return candidate;
    }
    return null;
  }

  /**
   * Labels a customer may not take under the operator's base domain.
   *
   * The list is short and the reason is concrete: a customer whose e-mail is
   * `edge@…` would otherwise be handed the exact hostname the panel tells every
   * other customer to CNAME their own domain to, and one whose e-mail is `www@…`
   * would take the operator's own front page. The address is derived from an
   * e-mail nobody at the operator chose, so the collision has to be refused
   * here rather than noticed later.
   */
  private reservedSlugs(): Set<string> {
    const reserved = new Set(RESERVED_SLUGS);
    const edgeLabel = tenantSlugForHost(this.config.edgeTarget, this.config.baseDomain);
    if (edgeLabel) reserved.add(edgeLabel);
    return reserved;
  }

  /** Containers, volumes and the tenant network — everything but the row. */
  private async destroyResources(slug: string): Promise<void> {
    const network = tenantNetworkName(slug);
    await this.removeContainer(tenantContainerName(slug));
    await this.removeContainer(tenantDbContainerName(slug));
    await this.removeVolume(tenantDataVolumeName(slug));
    await this.removeVolume(tenantCaddyVolumeName(slug));
    await this.removeVolume(tenantDbVolumeName(slug));
    // The edge and the API are still endpoints of the tenant network; Docker
    // will not remove it while they are.
    for (const member of this.tenantNetworkMembers()) {
      await this.disconnectNetwork(network, member);
    }
    await this.removeNetwork(network);
  }

  /** The operator containers that must reach a tenant instance: edge and API. */
  private tenantNetworkMembers(): string[] {
    return [
      this.config.edgeContainer,
      ...(this.config.apiContainer ? [this.config.apiContainer] : []),
    ];
  }

  /** Idempotent: an endpoint that is already on the network is not an error. */
  private async connectNetwork(network: string, container: string): Promise<void> {
    try {
      await this.docker.run(['network', 'connect', network, container], { timeoutMs: DOCKER_TIMEOUT_MS });
    } catch (error) {
      const message = dockerMessage(error);
      if (/already exists in network|already connected/i.test(message)) return;
      throw new ProvisionStepError(
        'docker',
        `could not attach ${container} to ${network}: ${message}` +
          (container === this.config.edgeContainer || container === this.config.apiContainer
            ? ' — HOSTING_EDGE_CONTAINER / HOSTING_API_CONTAINER must name running containers of this operator'
            : ''),
      );
    }
  }

  /** Idempotent: an endpoint that is already gone is a success. */
  private async disconnectNetwork(network: string, container: string): Promise<void> {
    try {
      await this.docker.run(['network', 'disconnect', '-f', network, container], { timeoutMs: DOCKER_TIMEOUT_MS });
    } catch (error) {
      const message = dockerMessage(error);
      if (isAbsent(error) || /is not connected/i.test(message)) return;
      this.logger.warn(`could not detach ${container} from ${network}: ${message}`);
      throw new ProvisionStepError('docker', `could not detach ${container} from ${network}: ${message}`);
    }
  }

  // ---- Docker --------------------------------------------------------------

  private async runDocker(args: string[]): Promise<string> {
    try {
      const { stdout } = await this.docker.run(args, { timeoutMs: DOCKER_TIMEOUT_MS });
      return stdout.trim();
    } catch (error) {
      throw new ProvisionStepError('docker', `docker ${args[0]} failed: ${dockerMessage(error)}`);
    }
  }

  private async ensureNetwork(name: string): Promise<{ created: boolean }> {
    const result = await ensureDockerNetwork(this.docker, name);
    if (!result.ok) {
      throw new ProvisionStepError('docker', `could not create the network ${name}: ${result.detail}`);
    }
    return { created: result.created };
  }

  private async createVolume(name: string): Promise<void> {
    await this.runDocker(['volume', 'create', name]);
  }

  private async stopContainer(name: string): Promise<void> {
    await this.runDocker(['stop', name]);
  }

  private async startContainer(name: string): Promise<void> {
    await this.runDocker(['start', name]);
  }

  /**
   * Something that is already gone is a success — a rollback and a removal both
   * have to be safe to run twice. Anything else raises: a `docker rm` that
   * genuinely failed means the instance is still there, and swallowing it would
   * let `remove` drop the row and leave a customer's container and volumes
   * behind with nothing left pointing at them.
   */
  private async removeContainer(name: string): Promise<void> {
    await this.destroy(['rm', '-f', '-v', name], `remove container ${name}`);
  }

  private async removeVolume(name: string): Promise<void> {
    await this.destroy(['volume', 'rm', '-f', name], `remove volume ${name}`);
  }

  private async removeNetwork(name: string): Promise<void> {
    await this.destroy(['network', 'rm', name], `remove network ${name}`);
  }

  private async destroy(args: string[], label: string): Promise<void> {
    try {
      await this.docker.run(args, { timeoutMs: DOCKER_TIMEOUT_MS });
    } catch (error) {
      if (isAbsent(error)) return;
      const message = dockerMessage(error);
      this.logger.warn(`could not ${label}: ${message}`);
      throw new ProvisionStepError('docker', `could not ${label}: ${message}`);
    }
  }

  private async reportRollback(result: { errors: { name: string; error: unknown }[] }): Promise<void> {
    for (const failed of result.errors) {
      this.logger.warn(`rollback step '${failed.name}' failed: ${describe(failed.error)}`);
    }
  }
}

// ---- Shared helpers --------------------------------------------------------

/**
 * The environment of a running container, as Docker reports it. Used by the
 * suspend gate and by the reconciler, both of which need a live tenant's probe
 * token and can only get it from the container that carries it.
 */
export async function readContainerEnv(
  docker: DockerCommandRunner,
  container: string,
): Promise<Record<string, string>> {
  const { stdout } = await docker.run(
    ['inspect', '--format', '{{json .Config.Env}}', container],
    { timeoutMs: DOCKER_TIMEOUT_MS },
  );

  const parsed: unknown = JSON.parse(stdout.trim() || 'null');
  if (!Array.isArray(parsed)) return {};

  const env: Record<string, string> = {};
  for (const entry of parsed) {
    if (typeof entry !== 'string') continue;
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    env[entry.slice(0, eq)] = entry.slice(eq + 1);
  }
  return env;
}

/**
 * True when a row points at containers or volumes of an instance that actually
 * came up. Only `markActive` writes these columns, so a row that never finished
 * provisioning has none of them — which is what separates "a Play that never
 * existed" from "a Play whose data is still on the host".
 */
export function hasInstanceReferences(tenant: TenantRecord): boolean {
  return Boolean(
    tenant.containerRef ?? tenant.dbContainerRef ?? tenant.dataVolume ?? tenant.dbVolume,
  );
}

/** The custom domains a tenant registered — its subdomain hosts are derived. */
export function customHostsOf(tenant: TenantRecord): string[] {
  return tenant.hosts.filter((host: TenantHostRecord) => host.kind === 'custom').map((host) => host.hostname);
}

/**
 * A DNS label out of the local part of an e-mail address. Everything that is
 * not a letter or a digit becomes a hyphen, runs collapse, and the result is
 * clipped to 24 characters so `<slug>.<base>` stays comfortably inside the 253
 * a hostname allows. An address whose local part survives as nothing at all
 * (`"+++"@example.com`) falls back to a fixed label, which the uniqueness loop
 * then suffixes.
 */
export function slugifyEmail(accountEmail: string): string {
  const local = accountEmail.split('@')[0] ?? '';
  const slug = local
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/g, '');
  // A leading digit is a legal DNS label; a leading hyphen is not, and neither
  // is the empty string.
  return slug.length > 0 ? slug : 'play';
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

class ProvisionStepError extends Error {
  readonly reason: ProvisionFailureReason;

  constructor(reason: ProvisionFailureReason, message: string) {
    super(message);
    this.name = 'ProvisionStepError';
    this.reason = reason;
  }
}

const SILENT_LOGGER: HostingLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

function notFound(slug: string): LifecycleResult {
  return {
    ok: false,
    reason: 'not_found',
    message: `no Play named '${slug}' is hosted here`,
    tenant: null,
  };
}

/**
 * `docker rm` / `volume rm` / `network rm` on something that no longer exists.
 *
 * Narrow on purpose: Docker answers "No such container/volume/network" for an
 * absent object, and matching anything looser — "not found", say — would read
 * "manifest for play-online:v0.1.0-rc.1 not found" as a successful removal and
 * let a real failure pass for a clean rollback.
 */
function isAbsent(error: unknown): boolean {
  return dockerMessage(error).toLowerCase().includes('no such');
}

/**
 * `execFile` puts the useful part of a Docker failure on stderr and leaves the
 * `Error.message` as "Command failed". The stderr is what an operator needs to
 * read on `tenants.last_error`.
 */
function dockerMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'stderr' in error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    if (typeof stderr === 'string' && stderr.trim()) return stderr.trim();
  }
  return describe(error);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
