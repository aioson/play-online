import { Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

// AC-RC-15, AC-CRP-14: restore current intentions through protected profiles.

export default class Resurrect extends BaseCommand {
  static override description = 'Restore intended app processes only after isolation is ready';

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({
      description: 'actor user id (audit trail). systemd unit passes "system"',
      default: 'system',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(Resurrect);
    const handle = await this.getServices(flags);
    const result = await handle.services.resurrect.resurrect({
      actorUserId: flags.actor,
    });

    if (!result.ok && !flags.json) {
      this.log(`⚠ protected restoration: ${result.errorMessage ?? 'failed'}`);
    }

    const lines = [
      result.ok ? '✔ protected restoration complete' : '⚠ protected restoration blocked',
      `  pm2 online       : ${result.online.length} (${result.online.join(', ') || '-'})`,
      `  reconciled→error : ${result.reconciledToError.length} (${result.reconciledToError.join(', ') || '-'})`,
    ];
    this.output(flags.json, result, lines);
    if (!result.ok) this.exit(1);
  }
}
