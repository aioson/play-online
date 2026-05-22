import { Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

// AC-RC-15: invoked by the systemd unit at boot to replay PM2's saved
// process list and reconcile apps rows stuck in 'installing' at crash time.

export default class Resurrect extends BaseCommand {
  static override description = 'Replay PM2 saved process list and reconcile apps left in "installing" by a crash/reboot';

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
      this.log(`⚠ pm2 resurrect: ${result.errorMessage ?? 'failed'}`);
      this.log('  (DB reconciliation ran anyway — see below)');
    }

    const lines = [
      `✔ resurrect complete`,
      `  pm2 online       : ${result.online.length} (${result.online.join(', ') || '-'})`,
      `  reconciled→error : ${result.reconciledToError.length} (${result.reconciledToError.join(', ') || '-'})`,
    ];
    this.output(flags.json, result, lines);
    if (!result.ok) this.exit(1);
  }
}
