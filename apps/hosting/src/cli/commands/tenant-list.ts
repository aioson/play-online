// `play-hosting tenant-list` — the directory, as the operator sees it.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09, AC-cloud-15).
//
// Every row, not only the live ones: a suspended Play and a `failed` one with
// its reason are exactly what an operator opens this for, and the `STATUS`
// column would be pointless if it only ever said `active`.
//
// The version is read from the instance itself — `docker inspect` for the probe
// token, then the instance's own `GET /api/health` — because the directory does
// not store it and must not: the release an instance runs is a fact about the
// instance, and a column here would be a copy that goes stale the moment
// somebody updates one (RULE-cloud-08). That read costs a Docker call and an
// HTTP round trip per tenant, so `--no-versions` turns it off.
//
// play-vivo (CAP-pv-hosted-heartbeat, AC-pv-07): the `LAST BEAT` column is the
// time the reconciler last delivered a heartbeat the instance accepted. An
// active Play without one for more than five minutes is marked `(stale)` —
// its schedules are about to read "Atrasado" or "Parado" on its own panel.

import { Flags } from '@oclif/core';

import { createTenantVersionLookup } from '../../api/server.js';
import type { TenantRecord } from '../../tenant-directory.js';
import { BaseCommand, tenantHostnames } from '../base.js';

export interface TenantListRow {
  slug: string;
  accountEmail: string;
  accountId: string;
  status: string;
  hosts: string[];
  version: string | null;
  lastError: string | null;
  aiosonPlayId: string | null;
  createdAt: Date;
  lastHeartbeatAt: Date | null;
  heartbeatStale: boolean;
}

/** Past this, an active Play without a heartbeat is marked stale (AC-pv-07). */
export const HEARTBEAT_STALE_MS = 5 * 60_000;

/**
 * Only an active Play can be stale: a suspended one gets no beat on purpose.
 * One that never received a beat counts from its creation, so a Play created a
 * minute ago is not flagged before its first reconcile pass.
 */
export function isHeartbeatStale(
  tenant: { status: string; lastHeartbeatAt: Date | null; createdAt: Date },
  now: Date,
): boolean {
  if (tenant.status !== 'active') return false;
  const since = tenant.lastHeartbeatAt ?? tenant.createdAt;
  return now.getTime() - since.getTime() > HEARTBEAT_STALE_MS;
}

export default class TenantList extends BaseCommand {
  static override description = 'List every hosted Play: slug, account, status, hostnames and release';

  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --no-versions',
    '<%= config.bin %> <%= command.id %> --json',
  ];

  static override flags = {
    ...BaseCommand.baseFlags,
    versions: Flags.boolean({
      description: 'ask each live instance which release it runs (--no-versions skips the probes)',
      default: true,
      allowNo: true,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(TenantList);
    const services = await this.getServices(flags);

    const tenants = await this.listTenants(services);
    const readVersion = flags.versions
      ? createTenantVersionLookup({ docker: services.docker, probe: services.probe })
      : async (): Promise<string | null> => null;

    const now = new Date();
    const rows: TenantListRow[] = await Promise.all(
      tenants.map(async (tenant) =>
        toTenantListRow(tenant, {
          baseDomain: services.config.baseDomain,
          // A probe that cannot answer is not an error here: the row is still a
          // row, and a Play whose instance is unreachable shows an empty version.
          version: await readVersion(tenant).catch(() => null),
          now,
        }),
      ),
    );

    if (flags.json) {
      this.output(true, rows, []);
      return;
    }

    if (rows.length === 0) {
      this.log(`(no Play hosted under ${services.config.baseDomain})`);
      return;
    }

    for (const line of renderTenantTable(rows)) this.log(line);

    // The reason a Play is not serving belongs next to it, but not inside a
    // column — `lastError` is a sentence, and it is what a customer sees on the
    // block page (AC-cloud-15).
    const explained = rows.filter((row) => row.lastError);
    if (explained.length > 0) {
      this.log('');
      for (const row of explained) this.log(`${row.slug}: ${row.lastError}`);
    }
  }
}

/** One directory row as `tenant-list` prints it — and as `--json` emits it. */
export function toTenantListRow(
  tenant: TenantRecord,
  context: { baseDomain: string; version: string | null; now: Date },
): TenantListRow {
  const lastHeartbeatAt = tenant.lastHeartbeatAt ?? null;
  return {
    slug: tenant.slug,
    accountEmail: tenant.accountEmail,
    accountId: tenant.accountId,
    status: tenant.status,
    hosts: tenantHostnames(tenant, context.baseDomain),
    version: context.version,
    lastError: tenant.lastError,
    aiosonPlayId: tenant.aiosonPlayId,
    createdAt: tenant.createdAt,
    lastHeartbeatAt,
    heartbeatStale: isHeartbeatStale(
      { status: tenant.status, lastHeartbeatAt, createdAt: tenant.createdAt },
      context.now,
    ),
  };
}

const HEADERS = ['SLUG', 'ACCOUNT', 'STATUS', 'HOSTS', 'VERSION', 'LAST BEAT'] as const;

export function renderTenantTable(rows: TenantListRow[]): string[] {
  const cells = rows.map((row) => [
    row.slug,
    row.accountEmail,
    row.status,
    describeHosts(row.hosts),
    row.version ?? '-',
    describeBeat(row),
  ]);

  const widths = HEADERS.map((header, column) =>
    Math.max(header.length, ...cells.map((cell) => (cell[column] ?? '').length)),
  );
  const line = (cell: readonly string[]): string =>
    cell.map((value, column) => value.padEnd(widths[column] ?? 0)).join('  ').trimEnd();

  return [line(HEADERS), widths.map((width) => '-'.repeat(width)).join('  '), ...cells.map(line)];
}

/** UTC, to the second, as everything in the directory (AC-pv-07). */
function describeBeat(row: Pick<TenantListRow, 'lastHeartbeatAt' | 'heartbeatStale'>): string {
  const at = row.lastHeartbeatAt ? `${row.lastHeartbeatAt.toISOString().slice(0, 19)}Z` : '-';
  return row.heartbeatStale ? `${at} (stale)` : at;
}

/** The address the customer was given, plus how many more hostnames answer. */
function describeHosts(hosts: string[]): string {
  const [first, ...rest] = hosts;
  if (!first) return '-';
  return rest.length > 0 ? `${first} (+${rest.length})` : first;
}
