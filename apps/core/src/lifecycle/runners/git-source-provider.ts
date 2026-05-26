import type { ScriptRunner } from '../ports.js';

export interface GitCloneInput {
  repoUrl: string;
  branch: string;
  targetDir: string;
  sshKeyPath?: string;
  accessToken?: string;
}

export interface GitPullInput {
  targetDir: string;
  branch: string;
  sshKeyPath?: string;
  accessToken?: string;
}

export interface GitResult {
  commitHash: string;
  commitMsg: string;
  changed: boolean;
}

export interface GitSourceProviderLike {
  clone(input: GitCloneInput): Promise<GitResult>;
  pull(input: GitPullInput): Promise<GitResult>;
}

export class GitSourceProvider implements GitSourceProviderLike {
  constructor(private readonly scripts: ScriptRunner) {}

  async clone(input: GitCloneInput): Promise<GitResult> {
    const env = this.authEnv(input);
    const cloneUrl = this.resolveUrl(input.repoUrl, input.accessToken);

    const result = await this.scripts.run({
      cwd: '.',
      command: 'git',
      args: ['clone', '--branch', input.branch, '--single-branch', '--depth', '1', cloneUrl, input.targetDir],
      env,
      timeoutMs: 120_000,
    });
    if (result.exitCode !== 0) {
      throw new Error(`git clone failed (exit=${result.exitCode}): ${result.stderr.slice(0, 1024)}`);
    }

    return this.readHead(input.targetDir);
  }

  async pull(input: GitPullInput): Promise<GitResult> {
    const env = this.authEnv(input);

    const beforeHash = await this.getCommitHash(input.targetDir);

    const result = await this.scripts.run({
      cwd: input.targetDir,
      command: 'git',
      args: ['pull', 'origin', input.branch, '--ff-only'],
      env,
      timeoutMs: 120_000,
    });
    if (result.exitCode !== 0) {
      throw new Error(`git pull failed (exit=${result.exitCode}): ${result.stderr.slice(0, 1024)}`);
    }

    const head = await this.readHead(input.targetDir);
    head.changed = head.commitHash !== beforeHash;
    return head;
  }

  private async readHead(cwd: string): Promise<GitResult> {
    const hashResult = await this.scripts.run({
      cwd,
      command: 'git',
      args: ['rev-parse', 'HEAD'],
    });
    const commitHash = hashResult.stdout.trim().slice(0, 40);

    const msgResult = await this.scripts.run({
      cwd,
      command: 'git',
      args: ['log', '-1', '--format=%s'],
    });
    const commitMsg = msgResult.stdout.trim().slice(0, 255);

    return { commitHash, commitMsg, changed: true };
  }

  private async getCommitHash(cwd: string): Promise<string> {
    const result = await this.scripts.run({
      cwd,
      command: 'git',
      args: ['rev-parse', 'HEAD'],
    });
    return result.stdout.trim().slice(0, 40);
  }

  private resolveUrl(repoUrl: string, accessToken?: string): string {
    if (accessToken && repoUrl.startsWith('https://')) {
      const url = new URL(repoUrl);
      url.username = 'x-access-token';
      url.password = accessToken;
      return url.toString();
    }
    return repoUrl;
  }

  private authEnv(input: { sshKeyPath?: string; accessToken?: string }): Record<string, string> {
    if (input.sshKeyPath) {
      return {
        GIT_SSH_COMMAND: `ssh -i ${input.sshKeyPath} -o StrictHostKeyChecking=accept-new -o BatchMode=yes`,
      };
    }
    return {};
  }
}
