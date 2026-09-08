// `play-hosting tenant-remove` — the only command that discards a customer.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-15).
//
// AC-cloud-15 puts an explicit confirmation between an operator and a customer's
// data, and this file is the CLI half of it: without `--confirm=<slug>` the
// command does nothing at all. Nothing means nothing — it returns before
// `getServices`, so no configuration is read, no database connection is opened
// and the Docker socket is never touched. The refusal is decided by two strings
// this process already has, which is what makes "it did not act" observable
// without a running stack.
//
// The provisioner checks the same thing again against the record it read
// (`confirm !== tenant.slug` → `confirm_mismatch`, before any route or container
// is touched). Two checks, on purpose: this one is the operator's gate, that one
// is the invariant of the API and the CLI alike.

import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class TenantRemove extends BaseCommand {
  static override description =
    'Remove a Play for good: stops it, deletes its containers, volumes and edge routes, and drops it from the directory. Requires --confirm=<slug>';

  static override examples = ['<%= config.bin %> <%= command.id %> cliente --confirm=cliente'];

  static override args = {
    slug: Args.string({ description: 'tenant slug (the label before the base domain)', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    confirm: Flags.string({
      description: 'type the slug again to confirm; without it nothing happens',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(TenantRemove);
    const slug = args.slug;

    if (flags.confirm === undefined) {
      this.refuse(flags.json, 'confirm_required', slug, [
        `✖ nothing was removed: ${slug} needs an explicit confirmation`,
        `  removing it discards the instance's database and files for good — the hosting mode keeps no copy of them`,
        `  the customer's apps, domains, sessions and audit all live inside that instance`,
        '',
        `  to go through with it:  ${this.config.bin} tenant-remove ${slug} --confirm=${slug}`,
        `  to take it off the air without losing anything:  ${this.config.bin} tenant-suspend ${slug} --reason="…"`,
      ]);
    }

    if (flags.confirm !== slug) {
      this.refuse(flags.json, 'confirm_mismatch', slug, [
        `✖ nothing was removed: --confirm=${flags.confirm} does not match ${slug}`,
        `  type the slug exactly:  ${this.config.bin} tenant-remove ${slug} --confirm=${slug}`,
      ]);
    }

    const { provisioner } = await this.getServices(flags);
    const result = await provisioner.remove({ slug, confirm: flags.confirm });

    if (!result.ok) {
      this.output(
        flags.json,
        {
          ok: false,
          reason: result.reason,
          message: result.message,
          slug: result.tenant?.slug ?? slug,
          status: result.tenant?.status ?? null,
        },
        [
          `✖ ${slug} was not removed (${result.reason})`,
          `  ${result.message}`,
          // The row keeps its references so the removal can be run again.
          ...(result.tenant ? [`  the directory kept it as '${result.tenant.status}'; run this again once the cause is gone`] : []),
        ],
      );
      this.exit(1);
    }

    this.output(flags.json, { ok: true, slug, status: 'removed' }, [
      `✔ ${slug} removed`,
      '  its containers, volumes and edge routes are gone, and the directory no longer knows it',
    ]);
  }

  /**
   * Exit 2: the command refused and changed nothing — distinct from exit 1,
   * which is a removal that was attempted and failed.
   */
  private refuse(json: boolean, reason: string, slug: string, lines: string[]): never {
    this.output(json, { ok: false, reason, slug, status: null }, lines);
    return this.exit(2);
  }
}
