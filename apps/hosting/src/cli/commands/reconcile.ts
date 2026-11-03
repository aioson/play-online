// `play-hosting reconcile` — one pass of the reconciler, on demand.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09).
//
// The hosting mode is not in anybody's serving path (RULE-cloud-07): stop it and
// every hosted Play keeps answering, because the edge holds its own routes and
// the instances hold their own data. What that costs is a directory that can
// drift while the mode is down — a container that went away, an edge that came
// back empty. `api/server-boot.ts` runs this same pass at boot and every 60 s;
// this command is the operator's way to run it now, and to read what it found.

import { BaseCommand } from '../base.js';

export default class Reconcile extends BaseCommand {
  static override description =
    'Run one reconciliation pass: compare the directory against the running containers, refresh each hostname set and republish the edge routes';

  static override examples = ['<%= config.bin %> <%= command.id %>', '<%= config.bin %> <%= command.id %> --json'];

  static override flags = {
    ...BaseCommand.baseFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(Reconcile);
    const { reconciler } = await this.getServices(flags);

    const report = await reconciler.reconcileOnce();

    const lines = [
      `✔ reconciled ${report.checked} ${report.checked === 1 ? 'Play' : 'Plays'} at ${report.checkedAt.toISOString()}`,
    ];
    push(lines, 'marked failed (container is gone)', report.missing);
    push(lines, 'stopped (container exists, not running)', report.stopped);
    push(lines, 'hostnames updated', report.hostsUpdated);
    push(lines, 'edge routes republished', report.routesPublished);
    push(lines, 'unreachable (health probe did not answer)', report.unreachable);
    push(lines, 'reattached to tenant networks', report.reattached);
    if (report.publicAiPublished) lines.push('  public AI gateway routes republished');
    // A labelled container with no row is never touched: it may be a Play from
    // an operator's other stack, and guessing would mean deleting a customer.
    push(lines, 'orphan containers (logged, not touched)', report.orphans);
    for (const failure of report.errors) lines.push(`  ✖ ${failure.slug}: ${failure.message}`);

    this.output(flags.json, report, lines);

    // A pass that could not read Docker at all reports `*` and changed nothing;
    // a script that runs this before a deploy has to be able to tell.
    if (report.errors.length > 0) this.exit(1);
  }
}

function push(lines: string[], label: string, slugs: string[]): void {
  if (slugs.length === 0) return;
  lines.push(`  ${label}: ${slugs.join(', ')}`);
}
