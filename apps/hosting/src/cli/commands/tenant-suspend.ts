// `play-hosting tenant-suspend` — take a Play off the air with a reason.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-15, BR-cloud-17).
//
// `--reason` is required because the customer reads it: the block page renders
// this exact string (`edge/pages.ts`), and a suspension with no explanation is
// a Play that stopped working for no visible cause.
//
// The waiting is the provisioner's, not this file's. `TenantProvisioner.suspend`
// takes the live routes down first — so no new install can start — and only then
// waits for the instance's own probe to report `busy: false` before stopping the
// container. An install already in flight finishes or rolls back inside the
// pipeline it was already in, and a suspension that could not happen safely
// simply did not happen: the routes go back and the Play stays active.

import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class TenantSuspend extends BaseCommand {
  static override description =
    'Suspend a Play: waits for any app install in flight to finish, stops the instance and serves the block page with the reason';

  static override examples = [
    '<%= config.bin %> <%= command.id %> cliente --reason="pagamento em atraso"',
    '<%= config.bin %> <%= command.id %> cliente --reason="instância travada" --force',
  ];

  static override args = {
    slug: Args.string({ description: 'tenant slug (the label before the base domain)', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    reason: Flags.string({
      description: 'why it is suspended — the customer reads this on the block page',
      required: true,
    }),
    force: Flags.boolean({
      description:
        "stop without waiting for the instance to report itself idle; only for an instance whose health probe stopped answering, since it can interrupt an app install",
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(TenantSuspend);
    const { provisioner } = await this.getServices(flags);

    if (!flags.force && !flags.json) {
      this.log(`waiting for ${args.slug} to finish whatever it is doing before stopping it…`);
    }

    const result = await provisioner.suspend({
      slug: args.slug,
      reason: flags.reason,
      force: flags.force,
    });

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
        [
          `✖ ${args.slug} was not suspended (${result.reason})`,
          `  ${result.message}`,
          ...(result.reason === 'busy'
            ? ['  nothing changed: the Play is still serving and its routes are back in place']
            : []),
        ],
      );
      this.exit(1);
    }

    const tenant = result.tenant;
    this.output(
      flags.json,
      {
        ok: true,
        slug: tenant?.slug ?? args.slug,
        status: tenant?.status ?? 'suspended',
        reason: tenant?.lastError ?? flags.reason,
      },
      [
        `✔ ${tenant?.slug ?? args.slug} suspended`,
        `  reason shown to the customer: ${tenant?.lastError ?? flags.reason}`,
        `  its data is untouched — 'tenant-resume' brings it back`,
      ],
    );
  }
}
