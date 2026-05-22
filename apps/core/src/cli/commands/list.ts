import { Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class List extends BaseCommand {
  static override description = 'List installed apps';

  static override flags = {
    ...BaseCommand.baseFlags,
    status: Flags.string({
      description: 'filter by status',
      options: ['installing', 'running', 'stopped', 'error', 'uninstalling'],
    }),
    take: Flags.integer({ description: 'page size (default 50)', default: 50 }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(List);
    const handle = await this.getServices(flags);

    const rows = await handle.services.prisma.app.findMany({
      where: flags.status
        ? { status: flags.status as 'installing' | 'running' | 'stopped' | 'error' | 'uninstalling' }
        : undefined,
      orderBy: { updatedAt: 'desc' },
      take: flags.take,
      select: {
        id: true,
        slug: true,
        version: true,
        status: true,
        installedAt: true,
        lastStartedAt: true,
      },
    });

    if (flags.json) {
      this.log(JSON.stringify(rows.map((r) => ({ ...r, id: r.id.toString() })), null, 2));
      return;
    }

    if (rows.length === 0) {
      this.log('(no apps installed)');
      return;
    }
    const header = padCols(['SLUG', 'VERSION', 'STATUS', 'INSTALLED', 'LAST STARTED']);
    this.log(header);
    this.log('-'.repeat(header.length));
    for (const r of rows) {
      this.log(
        padCols([
          r.slug,
          r.version,
          r.status,
          r.installedAt.toISOString().slice(0, 19),
          r.lastStartedAt ? r.lastStartedAt.toISOString().slice(0, 19) : '-',
        ]),
      );
    }
  }
}

const COL_WIDTHS = [24, 12, 14, 21, 21];
function padCols(cols: string[]): string {
  return cols.map((c, i) => c.padEnd(COL_WIDTHS[i] ?? 16)).join('');
}
