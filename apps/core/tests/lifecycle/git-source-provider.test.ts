import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import type { ScriptRunInput, ScriptRunner } from '../../src/lifecycle/ports.js';
import { ExecFileScriptRunner } from '../../src/lifecycle/runners/script-runner.js';
import {
  GIT_TOKEN_ENV,
  GITHUB_CREDENTIAL_ARGS,
  GitSourceProvider,
} from '../../src/lifecycle/runners/git-source-provider.js';

// SF-canal-repositorio-08 — the GitHub token never lands in a repository: not in
// the remote, not in the arguments of a process. Git asks for it through a helper
// scoped to github.com, and the value only travels in that one command's env.

const TOKEN = 'synthetic-gh-token';

function recordingRunner(): { runner: ScriptRunner; calls: ScriptRunInput[] } {
  const calls: ScriptRunInput[] = [];
  const runner: ScriptRunner = {
    run: async (input) => {
      calls.push(input);
      return { exitCode: 0, stdout: 'a'.repeat(40), stderr: '', durationMs: 1 };
    },
    hasPackageJson: async () => false,
    hasNpmScript: async () => false,
    hasPrismaSchema: async () => false,
  };
  return { runner, calls };
}

function firstGitCall(calls: ScriptRunInput[], subcommand: string): ScriptRunInput {
  const call = calls.find((c) => c.args.includes(subcommand));
  if (!call) throw new Error(`git ${subcommand} did not run`);
  return call;
}

describe('SF-canal-repositorio-08: the token stays out of arguments and remotes', () => {
  it('clone: the URL is the one given, and the token is only in the env of that command', async () => {
    const { runner, calls } = recordingRunner();
    await new GitSourceProvider(runner).clone({
      repoUrl: 'https://github.com/acme/app.git',
      branch: 'main',
      targetDir: '/tmp/app',
      accessToken: TOKEN,
    });

    const clone = firstGitCall(calls, 'clone');
    expect(clone.args.join(' ')).not.toContain(TOKEN);
    expect(clone.args).toContain('https://github.com/acme/app.git');
    expect(clone.env?.[GIT_TOKEN_ENV]).toBe(TOKEN);

    // Reading HEAD afterwards has no reason to carry the credential.
    for (const call of calls.filter((c) => c !== clone)) {
      expect(call.env?.[GIT_TOKEN_ENV]).toBeUndefined();
    }
  });

  it('pull: uses the token it is given, through the helper', async () => {
    const { runner, calls } = recordingRunner();
    await new GitSourceProvider(runner).pull({ targetDir: '/tmp/app', branch: 'main', accessToken: TOKEN });

    const pull = firstGitCall(calls, 'pull');
    expect(pull.args.slice(0, GITHUB_CREDENTIAL_ARGS.length)).toEqual(GITHUB_CREDENTIAL_ARGS);
    expect(pull.args.join(' ')).not.toContain(TOKEN);
    expect(pull.env?.[GIT_TOKEN_ENV]).toBe(TOKEN);
  });

  it('without a token there is no helper and no credential in the env', async () => {
    const { runner, calls } = recordingRunner();
    await new GitSourceProvider(runner).pull({ targetDir: '/tmp/app', branch: 'main' });

    const pull = firstGitCall(calls, 'pull');
    expect(pull.args).toEqual(['pull', 'origin', 'main', '--ff-only']);
    expect(pull.env?.[GIT_TOKEN_ENV]).toBeUndefined();
  });

  it('an SSH key keeps working, without a helper', async () => {
    const { runner, calls } = recordingRunner();
    await new GitSourceProvider(runner).pull({ targetDir: '/tmp/app', branch: 'main', sshKeyPath: '/keys/id' });

    const pull = firstGitCall(calls, 'pull');
    expect(pull.args).toEqual(['pull', 'origin', 'main', '--ff-only']);
    expect(pull.env?.GIT_SSH_COMMAND).toContain('/keys/id');
  });
});

describe('the credential helper, on real git', () => {
  function fill(url: { host: string; protocol?: string }) {
    return spawnSync('git', [...GITHUB_CREDENTIAL_ARGS, 'credential', 'fill'], {
      input: `protocol=${url.protocol ?? 'https'}\nhost=${url.host}\n\n`,
      encoding: 'utf8',
      env: { ...process.env, [GIT_TOKEN_ENV]: TOKEN, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' },
    });
  }

  it('answers for github.com', () => {
    const result = fill({ host: 'github.com' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('username=x-access-token');
    expect(result.stdout).toContain(`password=${TOKEN}`);
  });

  it.each([
    ['another host', { host: 'evil.test' }],
    ['a lookalike subdomain', { host: 'github.com.evil.test' }],
    ['a subdomain of github.com', { host: 'gist.github.com' }],
    ['another port', { host: 'github.com:8443' }],
    ['plain http', { host: 'github.com', protocol: 'http' }],
  ])('stays silent for %s', (_label, url) => {
    const result = fill(url);
    expect(result.stdout).not.toContain(TOKEN);
    expect(result.status).not.toBe(0);
  });
});

describe('a real clone with a token', () => {
  function everyFileIn(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? everyFileIn(path) : [path];
    });
  }

  it('leaves nothing of the token inside the repository', async () => {
    const root = mkdtempSync(join(tmpdir(), 'git-source-'));
    const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
    const bare = join(root, 'origin.git');
    const seed = join(root, 'seed');
    git(root, 'init', '-q', '--bare', '-b', 'main', bare);
    git(root, 'init', '-q', '-b', 'main', seed);
    writeFileSync(join(seed, 'file.txt'), 'content');
    git(seed, 'add', '-A');
    git(seed, '-c', 'user.email=dev@bench.test', '-c', 'user.name=dev', 'commit', '-qm', 'seed');
    git(seed, 'push', '-q', bare, 'main');

    const target = join(root, 'clone');
    await new GitSourceProvider(new ExecFileScriptRunner()).clone({
      repoUrl: pathToFileURL(bare).href,
      branch: 'main',
      targetDir: target,
      accessToken: TOKEN,
    });

    const files = everyFileIn(join(target, '.git'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(readFileSync(file).includes(TOKEN)).toBe(false);
  });
});
