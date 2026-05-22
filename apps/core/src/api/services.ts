import type { PrismaClient } from '@prisma/client';

import { AuditLogger, PrismaAuditAdapter, RetentionCron, RetentionPolicy } from '../audit/index.js';
import {
  LifecycleInstall,
  LifecycleResurrect,
  LifecycleRestart,
  LifecycleUninstall,
  LifecycleUpdate,
  type Downloader,
  type Extractor,
  type EnvWriter,
  type ScriptRunner,
} from '../lifecycle/index.js';
import { FsEnvWriter } from '../lifecycle/runners/env-writer.js';
import { ExecFileScriptRunner } from '../lifecycle/runners/script-runner.js';
import {
  Pm2AppWrapper,
  type Pm2ClientLike,
} from '../pm2-wrapper/index.js';
import { PortAllocator } from '../port-allocator/index.js';
import { PrismaAllocationAdapter } from '../port-allocator/prisma-adapter.js';

// Bundled services consumed by the tRPC context. Built once at server boot
// and reused across all requests.

export interface AppServices {
  prisma: PrismaClient;
  audit: AuditLogger;
  retentionCron: RetentionCron;
  pm2: Pm2AppWrapper;
  portAllocator: PortAllocator;
  install: LifecycleInstall;
  uninstall: LifecycleUninstall;
  restart: LifecycleRestart;
  update: LifecycleUpdate;
  resurrect: LifecycleResurrect;
  /** Filesystem root for installs + ecosystem + logs. */
  installRoot: string;
}

export interface BuildServicesOptions {
  prisma: PrismaClient;
  /** Inject the PM2 client (real or fake). Production wires createPm2Client(). */
  pm2Client: Pm2ClientLike;
  /** Where installs live — defaults to /opt/aioson/play-online in prod. */
  installRoot: string;
  /** Path to the port-allocator file lock. */
  portLockPath?: string;
  /** Optional retention override. Default 90 days (BR-RC-09). */
  retentionDays?: number;
  /** Side-effect ports that the install/update orchestrators need. Production
   *  wiring (downloader + extractor) lands with slice 11 / Phase 5. */
  downloader: Downloader;
  extractor: Extractor;
  /** Defaults provided so callers can omit them in prod (or override in tests). */
  envWriter?: EnvWriter;
  scripts?: ScriptRunner;
}

export function buildServices(opts: BuildServicesOptions): AppServices {
  const audit = new AuditLogger({ adapter: new PrismaAuditAdapter(opts.prisma) });
  const retentionPolicy = new RetentionPolicy({
    adapter: new PrismaAuditAdapter(opts.prisma),
    retentionDays: opts.retentionDays,
  });
  const retentionCron = new RetentionCron({ policy: retentionPolicy });
  const pm2 = new Pm2AppWrapper({ client: opts.pm2Client });
  const portAllocator = new PortAllocator({
    adapter: new PrismaAllocationAdapter(opts.prisma),
    lockPath: opts.portLockPath,
  });
  const envWriter = opts.envWriter ?? new FsEnvWriter();
  const scripts = opts.scripts ?? new ExecFileScriptRunner();

  const install = new LifecycleInstall({
    prisma: opts.prisma,
    portAllocator,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
  });
  const uninstall = new LifecycleUninstall({ prisma: opts.prisma, pm2, audit });
  const restart = new LifecycleRestart({ prisma: opts.prisma, pm2, audit });
  const update = new LifecycleUpdate({
    prisma: opts.prisma,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
  });
  const resurrect = new LifecycleResurrect({ prisma: opts.prisma, pm2, audit });

  return {
    prisma: opts.prisma,
    audit,
    retentionCron,
    pm2,
    portAllocator,
    install,
    uninstall,
    restart,
    update,
    resurrect,
    installRoot: opts.installRoot,
  };
}
