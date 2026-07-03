import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import type { DockerCommandResult, DockerCommandRunner } from './types.js';

const execFileAsync = promisify(execFile);

export class DockerClient implements DockerCommandRunner {
  constructor(private readonly binary = 'docker') {}

  async run(args: string[], opts: { timeoutMs?: number } = {}): Promise<DockerCommandResult> {
    const result = await execFileAsync(this.binary, args, {
      encoding: 'utf8',
      timeout: opts.timeoutMs ?? 10_000,
      windowsHide: true,
    });
    return {
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
    };
  }
}
