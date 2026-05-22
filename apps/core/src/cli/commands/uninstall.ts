import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Uninstall extends BaseCommand {
  static override description = 'Uninstall an app (destructive: removes install dir, pm2 process, and apps row — audit preserved)';

  static override args = {
    slug: Args.string({ description: 'app slug', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({ description: 'actor user id', required: true }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Uninstall);
    const handle = await this.getServices(flags);

    const result = await handle.services.uninstall.uninstall({
      slug: args.slug,
      actorUserId: flags.actor,
    });

    if (!result.ok) {
      this.output(flags.json, result, [`✖ uninstall failed (${result.reason}): ${result.errorMessage ?? ''}`]);
      this.exit(1);
    }

    const lines = [
      `✔ uninstalled ${result.slug}`,
      `  ran: ${result.ranSteps.join(' → ')}`,
    ];
    if (result.partialFailures.length > 0) {
      lines.push('  partial failures:');
      for (const f of result.partialFailures) {
        lines.push(`    - ${f.step}: ${f.error}`);
      }
    }
    this.output(flags.json, result, lines);
  }
}
