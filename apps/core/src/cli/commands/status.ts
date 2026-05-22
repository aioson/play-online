import { Args } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Status extends BaseCommand {
  static override description = 'Show status of a single app';

  static override args = { slug: Args.string({ description: 'app slug', required: true }) };

  static override flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Status);
    const handle = await this.getServices(flags);

    const app = await handle.services.prisma.app.findUnique({
      where: { slug: args.slug },
      include: {
        ports: true,
        runtime: true,
      },
    });

    if (!app) {
      this.error(`app '${args.slug}' not found`);
      return;
    }

    if (flags.json) {
      this.log(
        JSON.stringify(
          {
            ...app,
            id: app.id.toString(),
            ports: app.ports.map((p) => ({ ...p, id: p.id.toString(), appId: p.appId.toString() })),
            runtime: app.runtime
              ? { ...app.runtime, id: app.runtime.id.toString(), appId: app.runtime.appId.toString() }
              : null,
          },
          null,
          2,
        ),
      );
      return;
    }

    this.log(`slug:        ${app.slug}`);
    this.log(`version:     ${app.version}  (manifest_schema_version=${app.manifestSchemaVersion})`);
    this.log(`status:      ${app.status}`);
    this.log(`install_dir: ${app.installDir}`);
    this.log(`installed:   ${app.installedAt.toISOString()}`);
    this.log(`last_start:  ${app.lastStartedAt?.toISOString() ?? '-'}`);
    this.log('ports:');
    for (const p of app.ports) {
      this.log(`  - ${p.processName} → :${p.port} (kind=${p.kind})`);
    }
    if (app.runtime) {
      this.log(`runtime:`);
      this.log(`  pm2_process_id:   ${app.runtime.pm2ProcessId ?? '-'}`);
      this.log(`  crash_state:      ${app.runtime.crashState}`);
      this.log(`  restart_count60s: ${app.runtime.restartCount60s}`);
      this.log(`  last_seen:        ${app.runtime.lastSeen?.toISOString() ?? '-'}`);
      if (app.runtime.lastCrashError) {
        this.log(`  last_crash_error: ${app.runtime.lastCrashError.slice(0, 200)}`);
      }
    }
  }
}
