import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { AppIsolationService } from '../../app-runtime/migration-service.js';

export default class Isolation extends BaseCommand {
  static override description = 'Inspect isolation readiness or resume protected preparation; first-upgrade admission runs as root outside the legacy runtime';
  static override flags = {
    ...BaseCommand.baseFlags,
    status: Flags.boolean({ exclusive: ['preflight', 'resume'] }),
    preflight: Flags.boolean({ exclusive: ['status', 'resume'] }),
    resume: Flags.boolean({ exclusive: ['status', 'preflight'] }),
  };
  static override args = { operation: Args.string({ options: ['status', 'preflight', 'resume'], default: 'status' }) };
  async run(): Promise<void> {
    const { args, flags } = await this.parse(Isolation);
    const operation = flags.resume ? 'resume' : flags.preflight ? 'preflight' : flags.status ? 'status' : args.operation;
    const { services } = await this.getServices(flags);
    const isolation = new AppIsolationService(services);
    const result = operation === 'resume' ? await isolation.resume() : await isolation.status();
    if (operation === 'resume' && result.ready) {
      const restored = await services.resurrect.resurrect({ actorUserId: 'system' });
      if (!restored.ok) this.error(restored.errorMessage ?? 'protected_restore_failed');
    }
    this.output(flags.json, result, [`Isolation: ${result.ready ? 'ready' : 'blocked'} (${result.phase})`, ...result.reasons, ...result.apps.map((app) => `${app.slug}: ${app.phase ?? 'protected'}${app.reason ? ` (${app.reason})` : ''}`)]);
    if (!result.ready || (operation === 'preflight' && result.operations?.length)) this.exit(1);
  }
}
