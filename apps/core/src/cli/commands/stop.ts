import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Stop extends BaseCommand {
  static override description = 'Stop an app (PM2 process stays registered for resurrect)';

  static override args = { slug: Args.string({ description: 'app slug', required: true }) };

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({ description: 'actor user id', required: true }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Stop);
    const handle = await this.getServices(flags);
    const result = await handle.services.restart.stop({
      slug: args.slug,
      actorUserId: flags.actor,
    });
    if (!result.ok) {
      this.output(flags.json, result, [`✖ stop failed: ${result.errorMessage}`]);
      this.exit(1);
    }
    this.output(flags.json, result, [`✔ stopped ${result.slug}`]);
  }
}
