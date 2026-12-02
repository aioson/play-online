import { appResourceNames, ENV_NAME, ensureAppNetwork } from './app-engine.js';
import { DockerCommandError } from './client.js';
import type { DockerCommandRunner } from './types.js';
import type { EngineVolume } from '../lifecycle/ports.js';

// play-desktop-vps-bridge (CAP-pdvb-engine) — the migrations and the seed of a
// Docker app run in a throwaway container of the app's own image, on the app's
// network, so they reach the app's database by its name and nothing else. The
// variables go in as `-e NAME` (RULE-pdvb-03); the container is removed when
// the command ends, whatever its exit.

export interface ContainerScriptInput {
  slug: string;
  image: string;
  command: string[];
  env: Record<string, string>;
  volumes?: EngineVolume[];
  timeoutMs?: number;
  memoryMb?: number;
}

export interface ContainerScriptResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export class ContainerScriptRunner {
  constructor(private readonly docker: DockerCommandRunner) {}

  async run(input: ContainerScriptInput): Promise<ContainerScriptResult> {
    const names = appResourceNames(input.slug);
    await ensureAppNetwork(this.docker, input.slug);
    const env = Object.fromEntries(Object.entries(input.env).filter(([name]) => ENV_NAME.test(name)));
    const args = [
      'run', '--rm',
      '--network', names.network,
      '--memory', `${input.memoryMb ?? 512}m`,
      '--security-opt', 'no-new-privileges:true',
      '--label', `aioson.app=${input.slug}`,
      '--label', 'aioson.role=job',
      ...(input.volumes ?? []).flatMap(({ name, target }) => ['--mount', `type=volume,source=${name},target=${target}`]),
      ...Object.keys(env).sort().flatMap((name) => ['--env', name]),
      '--entrypoint', '',
      input.image,
      ...input.command,
    ];
    const started = Date.now();
    try {
      const out = await this.docker.run(args, { env, timeoutMs: input.timeoutMs ?? 10 * 60_000 });
      return { exitCode: 0, stdout: out.stdout, stderr: out.stderr, durationMs: Date.now() - started };
    } catch (err) {
      if (err instanceof DockerCommandError) {
        return { exitCode: err.exitCode ?? 1, stdout: err.stdout, stderr: err.stderr || err.message, durationMs: Date.now() - started };
      }
      throw err;
    }
  }
}
