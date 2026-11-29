import type { ScriptRunner } from '../ports.js';

// SF-canal-repositorio-08 — a token in the URL stayed in `.git/config`, within
// reach of the app. Git asks this helper instead: it answers only for github.com
// (SF-canal-repositorio-03), and the value exists only in the env of the command.
// A `-c` before the subcommand is never persisted. `apps/panel/lib/install-actions.ts`
// holds the same recipe until the Repository install moves here (SF-11).
export const GIT_TOKEN_ENV = 'AIOSON_GIT_TOKEN';
export const GITHUB_CREDENTIAL_ARGS: readonly string[] = [
  '-c',
  'credential.helper=',
  '-c',
  `credential.https://github.com.helper=!f() { test "$1" = get && printf 'username=x-access-token\npassword=%s\n' "$${GIT_TOKEN_ENV}"; }; f`,
];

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
    const auth = this.auth(input);

    const result = await this.scripts.run({
      cwd: '.',
      command: 'git',
      args: [...auth.args, 'clone', '--branch', input.branch, '--single-branch', '--depth', '1', input.repoUrl, input.targetDir],
      env: auth.env,
      timeoutMs: 120_000,
    });
    if (result.exitCode !== 0) {
      throw new Error(`git clone failed (exit=${result.exitCode}): ${result.stderr.slice(0, 1024)}`);
    }

    return this.readHead(input.targetDir);
  }

  async pull(input: GitPullInput): Promise<GitResult> {
    const auth = this.auth(input);

    const beforeHash = await this.getCommitHash(input.targetDir);

    const result = await this.scripts.run({
      cwd: input.targetDir,
      command: 'git',
      args: [...auth.args, 'pull', 'origin', input.branch, '--ff-only'],
      env: auth.env,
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

  private auth(input: { sshKeyPath?: string; accessToken?: string }): { args: readonly string[]; env: Record<string, string> } {
    if (input.sshKeyPath) {
      return {
        args: [],
        env: { GIT_SSH_COMMAND: `ssh -i ${input.sshKeyPath} -o StrictHostKeyChecking=accept-new -o BatchMode=yes` },
      };
    }
    if (input.accessToken) {
      return { args: GITHUB_CREDENTIAL_ARGS, env: { [GIT_TOKEN_ENV]: input.accessToken, GIT_TERMINAL_PROMPT: '0' } };
    }
    return { args: [], env: {} };
  }
}
