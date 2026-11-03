// AIOSON Play Online — the tenant directory of the hosting mode.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09).
//
// The directory answers three questions and nothing else: which account owns
// which Play, which containers and volumes carry it, and which hostnames the
// edge should route to it. It never holds tenant content — that lives in the
// instance, which is what keeps an instance exportable (RULE-cloud-08) and lets
// every Play keep serving while the hosting mode is down (RULE-cloud-07).
//
// Two shapes are exported on purpose:
//
//   - `TenantDirectoryLike` is what the provisioner, the reconciler, the edge
//     routes and the API program against, so each of them is unit-testable
//     against an in-memory fake — the same split `apps/core` uses for
//     `AppDomainStoreLike`.
//   - `TenantDirectoryClient` is the slice of the generated Prisma client this
//     module needs. It is declared structurally instead of imported because the
//     hosting client is generated into a workspace-local output
//     (`prisma/schema.prisma`), and a repository that has not run
//     `pnpm --filter @aioson-play-online/hosting prisma:generate` yet must still
//     typecheck. The real `PrismaClient` satisfies this shape; nothing here is a
//     stand-in for the database.

/** Lifecycle of one hosted instance. Mirrors `TenantStatus` in the schema. */
export type TenantStatus = 'provisioning' | 'active' | 'suspended' | 'removing' | 'failed';

/** Mirrors `TenantHostKind` in the schema. */
export type TenantHostKind = 'subdomain' | 'custom';

export interface TenantHostRecord {
  hostname: string;
  kind: TenantHostKind;
}

export interface TenantRecord {
  id: bigint;
  accountId: string;
  accountEmail: string;
  slug: string;
  status: TenantStatus;
  aiosonPlayId: string | null;
  containerRef: string | null;
  dbContainerRef: string | null;
  dataVolume: string | null;
  dbVolume: string | null;
  probeTokenHash: string | null;
  /**
   * Reason for the current non-active status: the failure that ended a
   * provisioning run, or what the operator typed when suspending. The block
   * page renders it (AC-cloud-15).
   */
  lastError: string | null;
  lastReconciledAt: Date | null;
  /** play-vivo (AC-pv-07) — the last heartbeat the instance's panel accepted. */
  lastHeartbeatAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  hosts: TenantHostRecord[];
}

export interface CreateProvisioningInput {
  accountId: string;
  accountEmail: string;
  slug: string;
  /** SHA-256 of `PLAY_PROBE_TOKEN`; the token itself never reaches the directory. */
  probeTokenHash: string;
  /** The `<slug>.<base>` hosts the operator's base domain gives this tenant. */
  hosts: TenantHostRecord[];
}

export interface CreateProvisioningResult {
  tenant: TenantRecord;
  /**
   * `false` when the account already had a Play and this call found it instead
   * of building another one (RULE-cloud-12, BR-cloud-16). The caller must not
   * start a provisioning pipeline in that case.
   */
  created: boolean;
}

/** Everything the provisioner learns only after the containers are up. */
export interface MarkActivePatch {
  aiosonPlayId?: string | null;
  containerRef?: string | null;
  dbContainerRef?: string | null;
  dataVolume?: string | null;
  dbVolume?: string | null;
}

/** Raised when the requested slug already belongs to a different account. */
export class TenantSlugTakenError extends Error {
  readonly slug: string;

  constructor(slug: string) {
    super(`Tenant slug '${slug}' is already taken by another account.`);
    this.name = 'TenantSlugTakenError';
    this.slug = slug;
  }
}

export interface TenantDirectoryLike {
  findByAccount(accountId: string): Promise<TenantRecord | null>;
  findBySlug(slug: string): Promise<TenantRecord | null>;
  /**
   * Host → tenant, the lookup behind the edge `ask` endpoint: a certificate is
   * only ever issued for a hostname some tenant registered (RULE-cloud-13), and
   * an unknown host resolves to nothing at all (BR-cloud-12).
   */
  findByHostname(hostname: string): Promise<TenantRecord | null>;
  /** Idempotent per account: an existing Play is returned, never duplicated. */
  createProvisioning(input: CreateProvisioningInput): Promise<CreateProvisioningResult>;
  /** Provisioning succeeded, or a suspended instance came back up. */
  markActive(id: bigint, patch?: MarkActivePatch): Promise<TenantRecord>;
  markSuspended(id: bigint, reason: string): Promise<TenantRecord>;
  markRemoving(id: bigint): Promise<TenantRecord>;
  markFailed(id: bigint, error: string): Promise<TenantRecord>;
  /** Drops the row; `tenant_hosts` follow by cascade. */
  remove(id: bigint): Promise<void>;
  /** Replaces the host set with what the instance reports, and stamps the probe. */
  replaceHosts(id: bigint, hosts: TenantHostRecord[]): Promise<TenantRecord>;
  /** play-vivo (AC-pv-07) — stamps the time a heartbeat reached the instance. */
  recordHeartbeat(id: bigint, at: Date): Promise<void>;
  listActive(): Promise<TenantRecord[]>;
}

// ---- Prisma-facing structural types ---------------------------------------

/**
 * The delegates are declared by hand, method by method, and only the methods
 * this module calls. Every argument type below has to stay assignable from the
 * generated client's deeply generic signatures (`SelectSubset<T, …>`), which is
 * why they are the narrowest shapes that still describe the query — a `where`
 * typed as `Record<string, unknown>` or an `include` typed as `unknown` would
 * compile here and stop accepting the real `PrismaClient`.
 *
 * These types mirror `prisma/schema.prisma`. When a column moves there, it moves
 * here, and every call site in this file stops compiling until it follows.
 */

type SortOrder = 'asc' | 'desc';

/** The unique keys of `tenants` — what findUnique/update/delete accept. */
type TenantUniqueWhere = { id: bigint } | { accountId: string } | { slug: string };

/** Filters used for reads that are not by unique key. */
type TenantFilterWhere =
  | { status: TenantStatus }
  | { hosts: { some: { hostname: string } } };

type TenantInclude = { hosts?: boolean };

/** Writable columns of `tenants`; the read-only timestamps are not here. */
type TenantWriteData = Partial<{
  accountId: string;
  accountEmail: string;
  slug: string;
  status: TenantStatus;
  aiosonPlayId: string | null;
  containerRef: string | null;
  dbContainerRef: string | null;
  dataVolume: string | null;
  dbVolume: string | null;
  probeTokenHash: string | null;
  lastError: string | null;
  lastReconciledAt: Date | null;
  lastHeartbeatAt: Date | null;
}>;

/** The columns a tenant row cannot be created without. */
type TenantCreateData = TenantWriteData & {
  accountId: string;
  accountEmail: string;
  slug: string;
};

interface TenantDelegate {
  findUnique(args: {
    where: TenantUniqueWhere;
    include?: TenantInclude;
  }): PromiseLike<TenantRow | null>;
  findFirst(args: {
    where: TenantFilterWhere;
    include?: TenantInclude;
  }): PromiseLike<TenantRow | null>;
  findMany(args: {
    where: TenantFilterWhere;
    include?: TenantInclude;
    orderBy?: { slug?: SortOrder };
  }): PromiseLike<TenantRow[]>;
  create(args: { data: TenantCreateData; include?: TenantInclude }): PromiseLike<TenantRow>;
  update(args: {
    where: TenantUniqueWhere;
    data: TenantWriteData;
    include?: TenantInclude;
  }): PromiseLike<TenantRow>;
  delete(args: { where: TenantUniqueWhere }): PromiseLike<TenantRow>;
}

type TenantHostWriteData = {
  tenantId: bigint;
  hostname: string;
  kind: TenantHostKind;
};

interface TenantHostDelegate {
  createMany(args: { data: TenantHostWriteData[] }): PromiseLike<{ count: number }>;
  deleteMany(args: { where: { tenantId: bigint } }): PromiseLike<{ count: number }>;
}

interface TenantHostRow {
  hostname: string;
  kind: string;
}

interface TenantRow {
  id: bigint;
  accountId: string;
  accountEmail: string;
  slug: string;
  status: string;
  aiosonPlayId: string | null;
  containerRef: string | null;
  dbContainerRef: string | null;
  dataVolume: string | null;
  dbVolume: string | null;
  probeTokenHash: string | null;
  lastError: string | null;
  lastReconciledAt: Date | null;
  lastHeartbeatAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  hosts?: TenantHostRow[];
}

/** What an interactive transaction hands the callback (no nested `$transaction`). */
export interface TenantDirectoryTransaction {
  tenant: TenantDelegate;
  tenantHost: TenantHostDelegate;
}

export interface TenantDirectoryClient extends TenantDirectoryTransaction {
  // Both of Prisma's `$transaction` forms are declared, even though only the
  // interactive one is used here: the generated client types them as an overload
  // pair, and a single-signature target would fail to match the batch form and
  // take the whole client with it.
  $transaction<P extends PromiseLike<unknown>[]>(operations: [...P]): Promise<unknown[]>;
  $transaction<R>(fn: (tx: TenantDirectoryTransaction) => Promise<R>): Promise<R>;
}

// ---- Implementation --------------------------------------------------------

const WITH_HOSTS = { hosts: true } as const;

export class PrismaTenantDirectory implements TenantDirectoryLike {
  private readonly prisma: TenantDirectoryClient;

  constructor(prisma: TenantDirectoryClient) {
    this.prisma = prisma;
  }

  async findByAccount(accountId: string): Promise<TenantRecord | null> {
    const row = await this.prisma.tenant.findUnique({
      where: { accountId },
      include: WITH_HOSTS,
    });
    return row ? toRecord(row) : null;
  }

  async findBySlug(slug: string): Promise<TenantRecord | null> {
    const row = await this.prisma.tenant.findUnique({
      where: { slug: slug.toLowerCase() },
      include: WITH_HOSTS,
    });
    return row ? toRecord(row) : null;
  }

  async findByHostname(hostname: string): Promise<TenantRecord | null> {
    const row = await this.prisma.tenant.findFirst({
      where: { hosts: { some: { hostname: normalizeHostname(hostname) } } },
      include: WITH_HOSTS,
    });
    return row ? toRecord(row) : null;
  }

  /**
   * One Play per account (RULE-cloud-12). The check is not a read-then-write
   * race waiting to happen: `tenants.account_id` is UNIQUE, so two concurrent
   * "Criar meu Play" clicks end with one row and one loser, and the loser reads
   * the winner's row back instead of failing (BR-cloud-16).
   */
  async createProvisioning(input: CreateProvisioningInput): Promise<CreateProvisioningResult> {
    const existing = await this.findByAccount(input.accountId);
    if (existing) return { tenant: existing, created: false };

    const slug = input.slug.toLowerCase();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.tenant.create({
          data: {
            accountId: input.accountId,
            accountEmail: input.accountEmail,
            slug,
            status: 'provisioning',
            probeTokenHash: input.probeTokenHash,
          },
        });
        if (input.hosts.length > 0) {
          await tx.tenantHost.createMany({
            data: input.hosts.map((host) => ({
              tenantId: row.id,
              hostname: normalizeHostname(host.hostname),
              kind: host.kind,
            })),
          });
        }
        const withHosts = await tx.tenant.findUnique({
          where: { id: row.id },
          include: WITH_HOSTS,
        });
        return toRecord(withHosts ?? row);
      });
      return { tenant: created, created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;

      // Lost the race, or the slug belongs to somebody else. The account is the
      // authority: if it now has a Play, that Play is the answer.
      const winner = await this.findByAccount(input.accountId);
      if (winner) return { tenant: winner, created: false };
      throw new TenantSlugTakenError(slug);
    }
  }

  async markActive(id: bigint, patch: MarkActivePatch = {}): Promise<TenantRecord> {
    return this.updateTenant(id, {
      status: 'active',
      lastError: null,
      ...definedOnly(patch),
    });
  }

  async markSuspended(id: bigint, reason: string): Promise<TenantRecord> {
    return this.updateTenant(id, { status: 'suspended', lastError: reason });
  }

  async markRemoving(id: bigint): Promise<TenantRecord> {
    return this.updateTenant(id, { status: 'removing' });
  }

  async markFailed(id: bigint, error: string): Promise<TenantRecord> {
    return this.updateTenant(id, { status: 'failed', lastError: error });
  }

  async remove(id: bigint): Promise<void> {
    await this.prisma.tenant.delete({ where: { id } });
  }

  /**
   * The host set the instance itself reports, replacing whatever was there.
   * Also stamps `lastReconciledAt`: this call is the reconciler's probe landing,
   * whether or not the hosts changed.
   */
  async replaceHosts(id: bigint, hosts: TenantHostRecord[]): Promise<TenantRecord> {
    return this.prisma.$transaction(async (tx) => {
      await tx.tenantHost.deleteMany({ where: { tenantId: id } });
      if (hosts.length > 0) {
        await tx.tenantHost.createMany({
          data: hosts.map((host) => ({
            tenantId: id,
            hostname: normalizeHostname(host.hostname),
            kind: host.kind,
          })),
        });
      }
      const row = await tx.tenant.update({
        where: { id },
        data: { lastReconciledAt: new Date() },
        include: WITH_HOSTS,
      });
      return toRecord(row);
    });
  }

  async recordHeartbeat(id: bigint, at: Date): Promise<void> {
    await this.prisma.tenant.update({ where: { id }, data: { lastHeartbeatAt: at } });
  }

  async listActive(): Promise<TenantRecord[]> {
    const rows = await this.prisma.tenant.findMany({
      where: { status: 'active' },
      include: WITH_HOSTS,
      orderBy: { slug: 'asc' },
    });
    return rows.map(toRecord);
  }

  private async updateTenant(id: bigint, data: TenantWriteData): Promise<TenantRecord> {
    const row = await this.prisma.tenant.update({
      where: { id },
      data,
      include: WITH_HOSTS,
    });
    return toRecord(row);
  }
}

/** Lowercase and drop the root label, matching `tenant_hosts.hostname`. */
export function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.+$/, '');
}

function toRecord(row: TenantRow): TenantRecord {
  return {
    id: row.id,
    accountId: row.accountId,
    accountEmail: row.accountEmail,
    slug: row.slug,
    status: row.status as TenantStatus,
    aiosonPlayId: row.aiosonPlayId,
    containerRef: row.containerRef,
    dbContainerRef: row.dbContainerRef,
    dataVolume: row.dataVolume,
    dbVolume: row.dbVolume,
    probeTokenHash: row.probeTokenHash,
    lastError: row.lastError,
    lastReconciledAt: row.lastReconciledAt,
    lastHeartbeatAt: row.lastHeartbeatAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    hosts: (row.hosts ?? []).map((host) => ({
      hostname: host.hostname,
      kind: host.kind as TenantHostKind,
    })),
  };
}

/** Drops `undefined` keys so a partial patch never blanks a stored reference. */
function definedOnly(patch: MarkActivePatch): TenantWriteData {
  const out: TenantWriteData = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key as keyof MarkActivePatch] = value;
  }
  return out;
}

/** Prisma's unique-constraint failure, recognised without importing the client. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
