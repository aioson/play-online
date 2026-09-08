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

import { Flags } from '@oclif/core';

import { createTenantVersionLookup } from '../../api/server.js';
import { BaseCommand, tenantHostnames } from '../base.js';

interface TenantListRow {
  slug: string;
  accountEmail: string;
  accountId: string;
  status: string;
  hosts: string[];
  version: string | null;
  lastError: string | null;
  aiosonPlayId: string | null;
  createdAt: Date;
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

    const rows: TenantListRow[] = await Promise.all(
      tenants.map(async (tenant) => ({
        slug: tenant.slug,
        accountEmail: tenant.accountEmail,
        accountId: tenant.accountId,
        status: tenant.status,
        hosts: tenantHostnames(tenant, services.config.baseDomain),
        // A probe that cannot answer is not an error here: the row is still a
        // row, and a Play whose instance is unreachable shows an empty version.
        version: await readVersion(tenant).catch(() => null),
        lastError: tenant.lastError,
        aiosonPlayId: tenant.aiosonPlayId,
        createdAt: tenant.createdAt,
      })),
    );

    if (flags.json) {
      this.output(true, rows, []);
      return;
    }

    if (rows.length === 0) {
      this.log(`(no Play hosted under ${services.config.baseDomain})`);
      return;
    }

    for (const line of renderTable(rows)) this.log(line);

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

const HEADERS = ['SLUG', 'ACCOUNT', 'STATUS', 'HOSTS', 'VERSION'] as const;

function renderTable(rows: TenantListRow[]): string[] {
  const cells = rows.map((row) => [
    row.slug,
    row.accountEmail,
    row.status,
    describeHosts(row.hosts),
    row.version ?? '-',
  ]);

  const widths = HEADERS.map((header, column) =>
    Math.max(header.length, ...cells.map((cell) => (cell[column] ?? '').length)),
  );
  const line = (cell: readonly string[]): string =>
    cell.map((value, column) => value.padEnd(widths[column] ?? 0)).join('  ').trimEnd();

  return [line(HEADERS), widths.map((width) => '-'.repeat(width)).join('  '), ...cells.map(line)];
}

/** The address the customer was given, plus how many more hostnames answer. */
function describeHosts(hosts: string[]): string {
  const [first, ...rest] = hosts;
  if (!first) return '-';
  return rest.length > 0 ? `${first} (+${rest.length})` : first;
}
