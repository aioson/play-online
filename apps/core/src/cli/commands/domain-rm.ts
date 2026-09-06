import { Args, Flags } from '@oclif/core';

import { authOriginDriftNote } from '../auth-origin-note.js';
import { BaseCommand } from '../base.js';

export default class DomainRm extends BaseCommand {
  static override description =
    'Remove a hostname binding from an app (soft-delete; audit preserved).';

  static override examples = [
    'play-online domain-rm demo demo.example.com --actor usr_owner',
  ];

  static override args = {
    slug: Args.string({ description: 'installed app slug', required: true }),
    hostname: Args.string({ description: 'hostname to unbind', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({ description: 'actor user id', required: true }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(DomainRm);
    const handle = await this.getServices(flags);
    if (!handle.services.caddy) {
      this.output(flags.json, { ok: false, reason: 'caddy_not_configured' }, [
        '✖ Caddy admin is not configured (CADDY_ADMIN_URL empty).',
      ]);
      this.exit(1);
    }

    const result = await handle.services.caddy.proxy.unbind({
      slug: args.slug,
      hostname: args.hostname,
      actorUserId: flags.actor,
    });

    if (!result.ok) {
      this.output(flags.json, result, [
        `✖ domain-rm failed (${result.reason}): ${result.errorMessage}`,
      ]);
      this.exit(1);
    }

    // AC-ase-14 / QA-ASE-403: this path cannot sync the Auth binding, so it
    // says what it left behind. See `../auth-origin-note.js`.
    const driftNote = await authOriginDriftNote(handle.services.prisma, args.slug);

    const humanOutput = [`✔ ${args.hostname} unbound from ${args.slug}`];
    if (driftNote) humanOutput.push(driftNote);

    this.output(
      flags.json,
      {
        ok: true,
        appDomainId: result.appDomainId.toString(),
        authOriginDrift: driftNote !== null,
      },
      humanOutput,
    );
  }
}
