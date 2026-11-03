// AIOSON Play Online — bringing the directory back in line with reality.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09, BR-cloud-15).
//
// The hosting mode is not in the serving path. A hosted Play answers because a
// container is running with `--restart unless-stopped` and because the edge
// holds its route — neither of which needs this process to exist (RULE-cloud-07).
// The price of that independence is drift: while the hosting mode was down, a
// container may have been removed, an edge may have restarted with an empty
// route list, and customers may have installed apps on hostnames the directory
// has never heard of.
//
// This file is what pays that price, at boot and every minute after:
//
//   - a row that says `active` with no container behind it becomes `failed`,
//     carrying the reason, instead of quietly promising an address that answers
//     nothing;
//   - a container carrying the tenant label with no row behind it is *logged and
//     left alone* — it holds a customer's data, and the reconciler's job is to
//     correct the directory, never to delete an instance;
//   - the routes of every live tenant are republished by `@id`, which is what
//     makes an edge that came up empty fill itself back in;
//   - the hostnames each instance reports about itself become its `TenantHost`
//     rows, which is how a domain a customer connected inside their own panel
//     ends up routed and certificated by the edge (RULE-cloud-13);
//   - the edge and this API are attached back to the private network of every
//     running tenant (gateway-ia-central). A recreated container — a new image
//     of the API or of the edge — comes back with none of the attachments the
//     provisioner made, and without them the tenant stops being routable and
//     its apps stop reaching the AI gateway.
//
// Nothing here reads a tenant's database or content. Every fact it acts on comes
// from Docker or from the instance's own health probe.

import type { DockerCommandRunner } from '@aioson-play-online/core';

import type { HostingConfig } from './config.js';
import {
  EdgeRouter,
  PUBLIC_AI_ROUTE_ID,
  tenantContainerName,
  tenantSlugForHost,
  tenantSubdomainHost,
} from './edge/routes.js';
import {
  customHostsOf,
  readContainerEnv,
  sha256,
  TENANT_BEAT_TIMEOUT_MS,
  TENANT_LABEL,
  type TenantBeatResult,
  tenantNetworkName,
  type HostingLogger,
  type TenantProbeLike,
} from './provisioner.js';
import {
  normalizeHostname,
  type TenantDirectoryLike,
  type TenantHostRecord,
  type TenantRecord,
} from './tenant-directory.js';

export const DEFAULT_RECONCILE_INTERVAL_MS = 60_000;

const DOCKER_TIMEOUT_MS = 30_000;

/** What one Docker container carrying the tenant label tells us about itself. */
export interface TenantContainerFacts {
  name: string;
  slug: string;
  /** Docker's own container state: `running`, `exited`, `created`, … */
  state: string;
}

export interface ReconcileReport {
  checkedAt: Date;
  /** Directory rows examined this pass. */
  checked: number;
  /** `active` rows whose container is gone; each was marked `failed`. */
  missing: string[];
  /** `active` rows whose container exists but is not running. */
  stopped: string[];
  /** Containers with the tenant label and no row. Logged, never touched. */
  orphans: string[];
  /** Tenants whose `TenantHost` set changed this pass. */
  hostsUpdated: string[];
  /** Tenants whose edge routes were (re)published this pass. */
  routesPublished: string[];
  /** Live tenants whose health probe did not answer. Not an error state. */
  unreachable: string[];
  /** `<container> → <slug>` attachments put back this pass. */
  reattached: string[];
  /** gateway-ia-central — the public AI gateway's routes were (re)published this pass. */
  publicAiPublished: boolean;
  /** play-vivo (AC-pv-06) — active tenants whose panel accepted this pass's heartbeat. */
  beaten: string[];
  /** Active tenants whose heartbeat did not land. Not an error state. */
  missedBeats: string[];
  errors: { slug: string; message: string }[];
}

export interface TenantReconcilerDeps {
  config: HostingConfig;
  directory: TenantDirectoryLike;
  docker: DockerCommandRunner;
  edge: EdgeRouter;
  probe: TenantProbeLike;
  logger?: HostingLogger;
  intervalMs?: number;
}

export class TenantReconciler {
  private readonly config: HostingConfig;
  private readonly directory: TenantDirectoryLike;
  private readonly docker: DockerCommandRunner;
  private readonly edge: EdgeRouter;
  private readonly probe: TenantProbeLike;
  private readonly logger: HostingLogger;
  private readonly intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: TenantReconcilerDeps) {
    this.config = deps.config;
    this.directory = deps.directory;
    this.docker = deps.docker;
    this.edge = deps.edge;
    this.probe = deps.probe;
    this.logger = deps.logger ?? SILENT_LOGGER;
    this.intervalMs = deps.intervalMs ?? DEFAULT_RECONCILE_INTERVAL_MS;
  }

  /** One pass. Safe to call at boot and safe to call again while nothing changed. */
  async reconcileOnce(): Promise<ReconcileReport> {
    const report: ReconcileReport = {
      checkedAt: new Date(),
      checked: 0,
      missing: [],
      stopped: [],
      orphans: [],
      hostsUpdated: [],
      routesPublished: [],
      unreachable: [],
      reattached: [],
      publicAiPublished: false,
      beaten: [],
      missedBeats: [],
      errors: [],
    };

    // Before Docker: the gateway's routes depend on nothing but the edge, and a
    // daemon hiccup must not keep VPS installations off the AI after an edge
    // restart.
    await this.reconcilePublicAi(report);

    let containers: Map<string, TenantContainerFacts>;
    try {
      containers = await listTenantContainers(this.docker);
    } catch (error) {
      // Without Docker there is no reality to compare the directory against.
      // Marking every tenant `failed` because the daemon hiccuped would be the
      // opposite of what this file is for.
      const message = describe(error);
      this.logger.error(`reconciliation skipped — could not list containers: ${message}`);
      report.errors.push({ slug: '*', message });
      return report;
    }

    const seen = new Set<string>();
    const active = await this.directory.listActive();

    // Before the probes: a recreated API is not on any tenant network yet, and
    // the probe of this very pass would otherwise report every tenant down.
    await this.reattachMembers(
      active.filter((tenant) => containers.get(tenant.slug)?.state === 'running').map((tenant) => tenant.slug),
      report,
    );

    for (const tenant of active) {
      seen.add(tenant.slug);
      report.checked += 1;
      try {
        await this.reconcileActive(tenant, containers.get(tenant.slug), report);
      } catch (error) {
        const message = describe(error);
        this.logger.warn(`reconciling ${tenant.slug} failed: ${message}`);
        report.errors.push({ slug: tenant.slug, message });
      }
    }

    // Whatever else carries the label. A suspended tenant lives here — its row
    // is not `active`, but its block route still has to survive an edge restart.
    for (const facts of containers.values()) {
      if (seen.has(facts.slug)) continue;
      seen.add(facts.slug);
      report.checked += 1;
      try {
        await this.reconcileUnlisted(facts, report);
      } catch (error) {
        const message = describe(error);
        this.logger.warn(`reconciling ${facts.slug} failed: ${message}`);
        report.errors.push({ slug: facts.slug, message });
      }
    }

    return report;
  }

  /** Starts the periodic pass. The timer never keeps the process alive on its own. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async tick(): Promise<void> {
    // A pass that outruns the interval must not overlap itself: two concurrent
    // passes would both try to republish the same routes.
    if (this.running) return;
    this.running = true;
    try {
      await this.reconcileOnce();
    } catch (error) {
      this.logger.error(`reconciliation pass failed: ${describe(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async reconcileActive(
    tenant: TenantRecord,
    facts: TenantContainerFacts | undefined,
    report: ReconcileReport,
  ): Promise<void> {
    if (!facts) {
      const message =
        'the instance container no longer exists — the Play is not serving and the directory was holding an address that answers nothing';
      this.logger.warn(`tenant ${tenant.slug}: ${message}`);
      await this.directory.markFailed(tenant.id, message);
      report.missing.push(tenant.slug);
      return;
    }

    if (facts.state !== 'running') {
      // Deliberately not a status change: a container that exists but is down
      // may be mid-restart, and this pass runs every minute. It is reported so
      // an operator sees it, and the routes are left alone.
      this.logger.warn(`tenant ${tenant.slug}: the instance container is '${facts.state}'`);
      report.stopped.push(tenant.slug);
      return;
    }

    // Republish first and unconditionally: after an edge restart this is the
    // only thing that puts the tenant back on the internet, and it must not
    // depend on the probe answering.
    await this.edge.publishTenant({ slug: tenant.slug, customHosts: customHostsOf(tenant) });
    report.routesPublished.push(tenant.slug);

    const token = await this.readProbeToken(tenant, facts.name);
    if (!token) {
      report.unreachable.push(tenant.slug);
      return;
    }

    // play-vivo (AC-pv-06) — the operator's heartbeat rides this same pass:
    // a hosted Play has no cron of its own, and the time a beat landed is what
    // `tenant-list` shows (AC-pv-07). A beat that misses is not an error state.
    await this.beat(tenant, facts.name, token, report);

    const health = await this.readHealth(tenant, facts.name, token);
    if (!health) {
      report.unreachable.push(tenant.slug);
      return;
    }

    const hosts = this.hostsFromHealth(tenant.slug, health.hostnames);
    const changed = !sameHostSet(tenant.hosts, hosts);

    // Called on every pass even when nothing changed: `replaceHosts` stamps
    // `last_reconciled_at`, which is how an operator tells a tenant that is
    // being checked from one that silently stopped being checked.
    const updated = await this.directory.replaceHosts(tenant.id, hosts);
    if (!changed) return;

    report.hostsUpdated.push(tenant.slug);
    this.logger.info(
      `tenant ${tenant.slug}: hostnames are now ${hosts.map((host) => host.hostname).join(', ')}`,
    );
    // A new custom domain only reaches the edge's matcher through a republish.
    await this.edge.publishTenant({
      slug: tenant.slug,
      customHosts: customHostsOf(updated),
    });
  }

  /**
   * gateway-ia-central (RULE-gic-19) — puts the public AI gateway's routes back
   * after an edge restart. Without `HOSTING_AI_PUBLIC_HOSTNAME` nothing is
   * published: that is the hosted-only operator.
   */
  private async reconcilePublicAi(report: ReconcileReport): Promise<void> {
    const hostname = this.config.ai.publicHostname;
    if (!hostname) return;
    try {
      report.publicAiPublished = await this.edge.ensurePublicAi(hostname);
      if (report.publicAiPublished) this.logger.info(`public AI gateway routes published for ${hostname}`);
    } catch (error) {
      const message = describe(error);
      this.logger.warn(`publishing the public AI gateway routes failed: ${message}`);
      report.errors.push({ slug: PUBLIC_AI_ROUTE_ID, message });
    }
  }

  /**
   * gateway-ia-central (AC-gic-05) — the edge and this API back on the network
   * of every running tenant. One `inspect` per member per pass; a `connect`
   * only for what is missing. A member Docker cannot describe is skipped, not
   * fatal: the pass still republishes routes and reads the rest.
   */
  private async reattachMembers(slugs: string[], report: ReconcileReport): Promise<void> {
    if (slugs.length === 0) return;
    const members = [this.config.edgeContainer, ...(this.config.apiContainer ? [this.config.apiContainer] : [])];

    for (const member of members) {
      let networks: Set<string>;
      try {
        networks = await containerNetworks(this.docker, member);
      } catch (error) {
        this.logger.warn(`could not read the networks of ${member}: ${describe(error)}`);
        continue;
      }

      for (const slug of slugs) {
        const network = tenantNetworkName(slug);
        if (networks.has(network)) continue;
        try {
          await this.docker.run(['network', 'connect', network, member], { timeoutMs: DOCKER_TIMEOUT_MS });
        } catch (error) {
          const message = describe(error);
          if (!/already exists in network|already connected/i.test(message)) {
            this.logger.warn(`could not reattach ${member} to ${network}: ${message}`);
            report.errors.push({ slug, message });
            continue;
          }
        }
        this.logger.info(`reattached ${member} to ${network}`);
        report.reattached.push(`${member} → ${slug}`);
      }
    }
  }

  /**
   * A labelled container whose row is not `active`: a suspended tenant, one
   * whose pipeline is still running, or nothing at all.
   */
  private async reconcileUnlisted(
    facts: TenantContainerFacts,
    report: ReconcileReport,
  ): Promise<void> {
    const tenant = await this.directory.findBySlug(facts.slug);

    if (!tenant) {
      // Never `docker rm`. This container is somebody's Play; the directory
      // losing track of it is the directory's problem, not the customer's.
      this.logger.warn(
        `container ${facts.name} carries ${TENANT_LABEL}=${facts.slug} but the directory has no such tenant — left running, untouched`,
      );
      report.orphans.push(facts.slug);
      return;
    }

    if (tenant.status === 'suspended') {
      await this.edge.blockTenant({ slug: tenant.slug, customHosts: customHostsOf(tenant) });
      report.routesPublished.push(tenant.slug);
      return;
    }

    // `provisioning` and `removing` belong to a pipeline that is running right
    // now; `failed` belongs to the operator. None of them is drift.
  }

  private async beat(
    tenant: TenantRecord,
    container: string,
    token: string,
    report: ReconcileReport,
  ): Promise<void> {
    if (!this.probe.beat) return;
    let result: TenantBeatResult;
    try {
      result = await this.probe.beat({
        host: container,
        token,
        installationState: 'active',
        timeoutMs: TENANT_BEAT_TIMEOUT_MS,
      });
    } catch (error) {
      result = { ok: false, reason: 'unreachable', errorMessage: describe(error) };
    }
    if (!result.ok) {
      this.logger.warn(`tenant ${tenant.slug}: heartbeat did not land (${result.errorMessage})`);
      report.missedBeats.push(tenant.slug);
      return;
    }
    await this.directory.recordHeartbeat(tenant.id, new Date());
    report.beaten.push(tenant.slug);
  }

  private async readHealth(tenant: TenantRecord, container: string, token: string) {
    const result = await this.probe.health({ host: container, token });
    if (result.ok) return result.health;

    this.logger.warn(`tenant ${tenant.slug}: health probe did not answer (${result.errorMessage})`);
    return null;
  }

  /** See `TenantProvisioner.readProbeToken`: the directory holds only the hash. */
  private async readProbeToken(tenant: TenantRecord, container: string): Promise<string | null> {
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
   * The host set of a tenant, as the tenant itself reports it, plus the address
   * the operator gave it — which the instance has no way of knowing it owns.
   *
   * A reported hostname that sits inside *another* tenant's subdomain namespace
   * is dropped. `tenant_hosts.hostname` is globally unique, so accepting one
   * would either fail the whole pass or hand one tenant an address (and a
   * certificate) belonging to another.
   */
  private hostsFromHealth(slug: string, reported: string[]): TenantHostRecord[] {
    const baseDomain = this.config.baseDomain;
    const subdomain = tenantSubdomainHost(slug, baseDomain);
    const hosts: TenantHostRecord[] = [{ hostname: subdomain, kind: 'subdomain' }];
    const seen = new Set<string>([subdomain]);

    for (const raw of reported) {
      const hostname = normalizeHostname(raw);
      if (!hostname || seen.has(hostname) || hostname.includes('*')) continue;

      const owner = tenantSlugForHost(hostname, baseDomain);
      if (owner !== null && owner !== slug) {
        this.logger.warn(
          `tenant ${slug} reported ${hostname}, which belongs to ${owner}'s address space — ignored`,
        );
        continue;
      }

      seen.add(hostname);
      hosts.push({ hostname, kind: owner === slug ? 'subdomain' : 'custom' });
    }

    return hosts;
  }
}

// ---- Docker ----------------------------------------------------------------

const PS_FORMAT = `{{.Names}}\t{{.Label "${TENANT_LABEL}"}}\t{{.State}}`;

/**
 * Every container the hosting mode ever created, running or not, keyed by slug.
 * `-a` matters: a suspended tenant is a stopped container, and leaving it out
 * would make the reconciler declare it missing and mark a healthy row `failed`.
 */
export async function listTenantContainers(
  docker: DockerCommandRunner,
): Promise<Map<string, TenantContainerFacts>> {
  const { stdout } = await docker.run(
    ['ps', '-a', '--filter', `label=${TENANT_LABEL}`, '--format', PS_FORMAT],
    { timeoutMs: DOCKER_TIMEOUT_MS },
  );

  const containers = new Map<string, TenantContainerFacts>();
  for (const line of stdout.split('\n')) {
    const [name = '', slug = '', state = ''] = line.trim().split('\t');
    if (!name || !slug) continue;
    containers.set(slug, { name, slug, state: state.toLowerCase() });
  }
  return containers;
}

/** The networks a container is attached to, by name. */
export async function containerNetworks(docker: DockerCommandRunner, container: string): Promise<Set<string>> {
  const { stdout } = await docker.run(
    ['inspect', '--format', '{{json .NetworkSettings.Networks}}', container],
    { timeoutMs: DOCKER_TIMEOUT_MS },
  );
  const parsed = JSON.parse(stdout.trim() || '{}') as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`docker inspect did not describe the networks of ${container}`);
  }
  return new Set(Object.keys(parsed));
}

/** The container name a tenant's row points at, or the one its slug implies. */
export function containerOf(tenant: TenantRecord): string {
  return tenant.containerRef ?? tenantContainerName(tenant.slug);
}

// ---- Helpers ---------------------------------------------------------------

function sameHostSet(current: TenantHostRecord[], next: TenantHostRecord[]): boolean {
  if (current.length !== next.length) return false;
  const key = (host: TenantHostRecord) => `${host.kind}:${host.hostname}`;
  const currentKeys = new Set(current.map(key));
  return next.every((host) => currentKeys.has(key(host)));
}

const SILENT_LOGGER: HostingLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
