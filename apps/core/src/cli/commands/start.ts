import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Start extends BaseCommand {
  static override description = 'Start an app via PM2';

  static override args = { slug: Args.string({ description: 'app slug', required: true }) };

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({ description: 'actor user id', required: true }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Start);
    const handle = await this.getServices(flags);
    const result = await handle.services.restart.start({
      slug: args.slug,
      actorUserId: flags.actor,
    });
    if (!result.ok) {
      this.output(flags.json, result, [`✖ start failed: ${result.errorMessage}`]);
      this.exit(1);
    }
    this.output(flags.json, result, [`✔ started ${result.slug}`]);
  }
}
