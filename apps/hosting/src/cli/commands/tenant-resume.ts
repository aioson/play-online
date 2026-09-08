// `play-hosting tenant-resume` — the inverse of `tenant-suspend`.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-15).
//
// `TenantProvisioner.resume` starts the database container, then the instance,
// then puts the live routes back in front of the block page — in that order, so
// the first request the customer's panel answers is one it can actually serve.
// Nothing was discarded while it was suspended, so there is no restore step:
// the volumes were never touched.

import { Args } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class TenantResume extends BaseCommand {
  static override description =
    'Resume a suspended Play: restarts the instance and puts its routes back on the edge';

  static override examples = ['<%= config.bin %> <%= command.id %> cliente'];

  static override args = {
    slug: Args.string({ description: 'tenant slug (the label before the base domain)', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(TenantResume);
    const { provisioner, edge } = await this.getServices(flags);

    const result = await provisioner.resume(args.slug);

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
        [`✖ ${args.slug} was not resumed (${result.reason})`, `  ${result.message}`],
      );
      this.exit(1);
    }

    const tenant = result.tenant;
    const slug = tenant?.slug ?? args.slug;
    this.output(
      flags.json,
      {
        ok: true,
        slug,
        status: tenant?.status ?? 'active',
        url: edge.tenantUrl(slug),
      },
      [`✔ ${slug} resumed`, `  address: ${edge.tenantUrl(slug)}`, `  status:  ${tenant?.status ?? 'active'}`],
    );
  }
}
