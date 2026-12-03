import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import type { WorkerPm2, WorkerLogs } from '../background/worker-supervisor.js';
import { workerProcessName } from '../pm2-wrapper/ecosystem-builder.js';
import type { Pm2ProcessEventListener } from '../pm2-wrapper/client.js';
import { APP_LABEL, appResourceNames, ENV_NAME, isNoSuchObject, ROLE_LABEL } from './app-engine.js';
import type { DockerEvent } from './state-reconciler.js';
import type { DockerCommandRunner } from './types.js';

export const WORKER_LABEL = 'aioson.worker';

function containerName(slug: string, name: string): string {
  return `aioson-app-${workerProcessName(slug, name)}`;
}

export class DockerWorkerEngine implements WorkerPm2 {
  constructor(private readonly docker: DockerCommandRunner) {}

  async startWorkers(input: Parameters<WorkerPm2['startWorkers']>[0]): Promise<string[]> {
    const { slug, rootDir, workers, run } = input;
    const targets = workers.filter((worker) => !run || run.includes(worker.name));
    const existing = await this.workerProcesses(slug);
    for (const worker of existing) {
      if (!workers.some(({ name }) => name === worker.name)) await this.remove(slug, worker.name);
    }
    if (!targets.length) return [];
    const names = appResourceNames(slug);
    const { stdout: image } = await this.docker.run(['inspect', '--format', '{{.Image}}', names.container]);
    const saved = await readEnvFile(join(rootDir, 'apps', slug, '.env'));
    const env = Object.fromEntries(Object.entries(saved?.values ?? {}).filter(([key]) => key !== 'PORT' && ENV_NAME.test(key)));
    for (const worker of targets) {
      const name = containerName(slug, worker.name);
      const memory = worker.memory;
      if (!/^\d+[kmg]$/i.test(memory)) throw new Error('invalid worker memory limit');
      await this.remove(slug, worker.name);
      await this.docker.run([
        'run', '--detach', '--name', name, '--network', names.network,
        '--memory', memory, '--memory-swap', memory, '--pids-limit', '512',
        '--security-opt', 'no-new-privileges:true', '--restart', 'unless-stopped',
        '--log-driver', 'journald', '--log-opt', `tag=${name}`,
        '--label', `${APP_LABEL}=${slug}`, '--label', `${ROLE_LABEL}=worker`, '--label', `${WORKER_LABEL}=${worker.name}`,
        '--add-host', 'host.docker.internal:host-gateway',
        ...Object.keys(env).flatMap((key) => ['--env', key]),
        '--entrypoint', '', image.trim(), ...worker.command.trim().split(/\s+/),
      ], { env, timeoutMs: 60_000 });
    }
    return targets.map(({ name }) => name);
  }

  async stopWorker(slug: string, name: string): Promise<void> {
    const container = containerName(slug, name);
    try {
      await this.docker.run(['update', '--restart', 'no', container]);
      await this.docker.run(['stop', '--time', '10', container], { timeoutMs: 30_000 });
    } catch (err) {
      if (!isNoSuchObject(err)) throw err;
    }
  }

  async workerProcesses(slug: string): ReturnType<WorkerPm2['workerProcesses']> {
    const { stdout } = await this.docker.run(['ps', '-aq', '--filter', `label=${APP_LABEL}=${slug}`, '--filter', `label=${ROLE_LABEL}=worker`]);
    const ids = stdout.trim().split(/\s+/).filter(Boolean);
    if (!ids.length) return [];
    const details = await this.docker.run(['inspect', '--format', `{{index .Config.Labels "${WORKER_LABEL}"}} {{.State.Status}} {{.RestartCount}}`, ...ids]);
    return details.stdout.trim().split(/\r?\n/).map((line) => {
      const [name = '', status, restarts] = line.split(' ');
      return {
        name,
        process: {
          name: workerProcessName(slug, name), pmId: -1, unstableRestarts: 0,
          status: status === 'running' ? 'online' : status === 'restarting' ? 'launching' : 'stopped',
          restartTime: Number(restarts) || 0,
        },
      };
    });
  }

  async logs(slug: string, name: string, lines: number): Promise<WorkerLogs> {
    try {
      const out = await this.docker.run(['logs', '--tail', String(lines), containerName(slug, name)], { timeoutMs: 15_000 });
      const entries = (value: string, prefix = '') => value.trimEnd().split(/\r?\n/).filter(Boolean).map((line) => prefix + line);
      return { name, lines: [...entries(out.stdout), ...entries(out.stderr, '[stderr] ')].slice(-lines), missing: false };
    } catch (err) {
      if (!isNoSuchObject(err)) throw err;
      return { name, lines: [], missing: true };
    }
  }

  async memory(slug: string, workers: string[]): Promise<Record<string, number>> {
    const names = new Map(workers.map((name) => [containerName(slug, name), name]));
    if (names.size === 0) return {};
    const result = await this.docker.run(['stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}}', ...names.keys()], { timeoutMs: 6_000 });
    const units: Record<string, number> = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 };
    const usage: Record<string, number> = {};
    for (const line of result.stdout.split(/\r?\n/)) {
      const fields = /^(\S+)\s+(\d+(?:\.\d+)?)([KMG]iB|B)\s*\//.exec(line);
      if (!fields?.[1] || !fields[2] || !fields[3]) continue;
      const name = names.get(fields[1]);
      if (name) usage[name] = Math.round(Number(fields[2]) * (units[fields[3]] ?? 1));
    }
    return usage;
  }

  async onProcessEvent(listener: Pm2ProcessEventListener): Promise<() => void> {
    let closed = false;
    let retry: NodeJS.Timeout | undefined;
    const open = () => {
      const child = spawn('docker', [
        'events', '--filter', 'type=container', '--filter', `label=${ROLE_LABEL}=worker`,
        '--filter', 'event=die', '--format', '{{json .}}',
      ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      child.on('error', () => undefined);
      child.on('close', () => {
        if (!closed) retry = setTimeout(() => { active = open(); }, 5_000).unref();
      });
      createInterface({ input: child.stdout }).on('line', (line) => {
        let attrs: Record<string, string> | undefined;
        try { attrs = (JSON.parse(line) as DockerEvent).Actor?.Attributes; } catch { return; }
        const slug = attrs?.[APP_LABEL];
        const name = attrs?.[WORKER_LABEL];
        if (slug && name) listener({
          name: workerProcessName(slug, name), event: 'exit', manually: attrs?.['exitCode'] === '143', at: Date.now(),
        });
      });
      return child;
    };
    let active = open();
    return () => { closed = true; clearTimeout(retry); active.kill(); };
  }

  private async remove(slug: string, name: string): Promise<void> {
    await this.stopWorker(slug, name);
    try { await this.docker.run(['rm', containerName(slug, name)]); }
    catch (err) { if (!isNoSuchObject(err)) throw err; }
  }
}
