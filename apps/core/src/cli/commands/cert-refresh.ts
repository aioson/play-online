import { BaseCommand } from '../base.js';

export default class CertRefresh extends BaseCommand {
  static override description =
    'Force-reconcile cert state: fires CertJobScheduler + CertWatcher ticks now.';

  static override examples = [
    'play-online cert-refresh',
    'play-online cert-refresh --json',
  ];

  static override flags = {
    ...BaseCommand.baseFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(CertRefresh);
    const handle = await this.getServices(flags);
    if (!handle.services.caddy) {
      this.output(flags.json, { ok: false, reason: 'caddy_not_configured' }, [
        '✖ Caddy admin is not configured (CADDY_ADMIN_URL empty).',
      ]);
      this.exit(1);
    }

    const [job, watch] = await Promise.all([
      handle.services.caddy.certJobScheduler.runNow(),
      handle.services.caddy.certWatcher.runNow(),
    ]);

    this.output(
      flags.json,
      {
        job: {
          outcome: job.outcome,
          jobId: job.jobId !== null ? job.jobId.toString() : null,
        },
        watcher: {
          certsSeen: watch.certsSeen,
          rowsUpdated: watch.rowsUpdated,
        },
      },
      [
        `CertJobScheduler tick: outcome=${job.outcome}${job.jobId !== null ? ` job_id=${job.jobId.toString()}` : ''}`,
        `CertWatcher tick: certs_seen=${watch.certsSeen} rows_updated=${watch.rowsUpdated}`,
      ],
    );
  }
}
