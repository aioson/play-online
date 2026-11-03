// `play-hosting tenant-db-grant` — banco-do-app (CAP-bda-provision, AC-bda-13,
// owner decision 6).
//
// A Play created after banco-do-app gets this in its create pipeline: the
// instance's `play` user administers the tenant's own database server, so the
// Catálogo creates each app's database there. A Play created before it runs
// this once. The grant is applied inside the database container by its own
// root, without the root password on any command line.
//
// A running instance restarts afterwards — MariaDB keeps a global grant away
// from connections that were already open — and, like `tenant-suspend`, it waits
// for the instance to report itself idle first, so an app install in flight is
// never cut off. A suspended Play just gets the grant; it applies on resume.

import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class TenantDbGrant extends BaseCommand {
  static override description =
    "Let a Play create its apps' databases: grants its database user the administration of the tenant's own database server, then restarts the instance";

  static override examples = [
    '<%= config.bin %> <%= command.id %> cliente',
    '<%= config.bin %> <%= command.id %> cliente --force',
  ];

  static override args = {
    slug: Args.string({ description: 'tenant slug (the label before the base domain)', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    force: Flags.boolean({
      description:
        'restart without waiting for the instance to report itself idle; only for an instance whose health probe stopped answering, since it can interrupt an app install',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(TenantDbGrant);
    const { provisioner } = await this.getServices(flags);

    const result = await provisioner.grantDatabaseAdmin({ slug: args.slug, force: flags.force });

    if (!result.ok) {
      this.output(
        flags.json,
        {
          ok: false,
          reason: result.reason,
          message: result.message,
          slug: result.tenant?.slug ?? args.slug,
          status: result.tenant?.status ?? null,
        },
        [`✖ ${args.slug}: the database grant did not complete (${result.reason})`, `  ${result.message}`],
      );
      this.exit(1);
    }

    const tenant = result.tenant;
    const status = tenant?.status ?? 'active';
    this.output(
      flags.json,
      { ok: true, slug: tenant?.slug ?? args.slug, status, restarted: status === 'active' },
      [
        `✔ ${tenant?.slug ?? args.slug} can create its apps' databases`,
        status === 'active'
          ? '  the instance restarted, so its core connects with the new privilege'
          : `  the Play is ${status}: the privilege applies when it is resumed`,
      ],
    );
  }
}
