import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { GitCloneInput, GitPullInput, GitResult, GitSourceProviderLike } from '../lifecycle/runners/git-source-provider.js';
import { GITHUB_CREDENTIAL_ARGS, GIT_TOKEN_ENV } from '../lifecycle/runners/git-source-provider.js';
import type { AppRuntimeClient } from './client.js';
import { IsolatedTarExtractor } from './environment.js';

const execute = promisify(execFile);
export interface RepositoryLocation { repoUrl: string; branch: string; commit: string | null }

export function trustedGitEnvironment(directory: string, accessToken?: string): Record<string, string> {
  return { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: directory, TMPDIR: directory, LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', ...(accessToken ? { [GIT_TOKEN_ENV]: accessToken } : {}) };
}

export function validateRepositorySource(repoUrl: string, branch: string): void {
  if (!/^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]{1,128}$/.test(branch)) throw new Error('invalid repository branch');
  if (/^git@[A-Za-z0-9.-]+:[A-Za-z0-9_./-]+$/.test(repoUrl)) return;
  const url = new URL(repoUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search) throw new Error('repository requires credential-free HTTPS or SSH');
}

/** Authenticated Git never sees an app-owned cwd, config, hook or environment. */
export class RepositorySource implements GitSourceProviderLike {
  constructor(private readonly runtime: AppRuntimeClient, private readonly locate: (slug: string) => Promise<RepositoryLocation>) {}

  clone(input: GitCloneInput): Promise<GitResult> {
    return this.publish(input.targetDir, { repoUrl: input.repoUrl, branch: input.branch, commit: null }, input);
  }

  async pull(input: GitPullInput): Promise<GitResult> {
    const { app } = await this.runtime.scope(input.targetDir);
    const location = await this.locate(app.slug);
    return this.publish(input.targetDir, { ...location, branch: input.branch }, input);
  }

  private async publish(target: string, location: RepositoryLocation, auth: { accessToken?: string; sshKeyPath?: string }): Promise<GitResult> {
    validateRepositorySource(location.repoUrl, location.branch);
    const { app, path } = await this.runtime.scope(target);
    if (path !== '.') throw new Error('Git publication target must be the app root');
    return this.runtime.operations.run(app.slug, async () => {
      await this.runtime.prepare(app);
      const staging = await mkdtemp(join(this.runtime.root, 'tarballs', 'git-'));
      const checkout = join(staging, 'checkout');
      const archive = join(staging, 'source.tgz');
      const env = trustedGitEnvironment(staging, auth.accessToken);
      if (auth.sshKeyPath) env.GIT_SSH_COMMAND = `ssh -i '${auth.sshKeyPath.replace(/'/g, "'\\''")}' -o StrictHostKeyChecking=accept-new -o BatchMode=yes`;
      const git = async (args: string[], cwd = staging) => execute('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'http.followRedirects=false', '-c', 'protocol.file.allow=never', '-c', 'protocol.ext.allow=never', ...(auth.accessToken ? GITHUB_CREDENTIAL_ARGS : []), ...args], { cwd, env, timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
      try {
        await git(['clone', '--branch', location.branch, '--single-branch', '--depth', '1', '--', location.repoUrl, checkout]);
        const commitHash = (await git(['rev-parse', 'HEAD'], checkout)).stdout.trim();
        if (!/^[a-f0-9]{40,64}$/.test(commitHash)) throw new Error('invalid repository commit');
        const commitMsg = (await git(['log', '-1', '--format=%s'], checkout)).stdout.trim().slice(0, 255);
        if (commitHash === location.commit) return { commitHash, commitMsg, changed: false };
        const tracked = (await git(['ls-files', '-z'], checkout)).stdout.split('\0').filter(Boolean);
        // Replace config with inert metadata before delivering .git to the app.
        await rm(join(checkout, '.git', 'hooks'), { recursive: true, force: true });
        await writeFile(join(checkout, '.git', 'config'), `[core]\nrepositoryformatversion = 0\nbare = false\n[remote "origin"]\nurl = ${location.repoUrl}\nfetch = +refs/heads/*:refs/remotes/origin/*\n`);
        await execute('tar', ['-czf', archive, '-C', checkout, '.'], { env: trustedGitEnvironment(staging), timeout: 120000 });
        // The process holding the token has exited. Everything below runs as the app.
        const ownEnv = await this.runtime.file<boolean>(app, 'exists', '.env') ? await this.runtime.file<string>(app, 'read', '.env') : null;
        const meta = join(this.runtime.root, 'logs', app.slug, 'git-source.json');
        const previous = await readFile(meta, 'utf8').then((value) => JSON.parse(value) as { tracked: string[] }).catch(() => ({ tracked: [] }));
        for (const path of previous.tracked) {
          if (path !== '.env' && !tracked.includes(path)) await this.runtime.file(app, 'remove', path);
        }
        if (await this.runtime.file(app, 'exists', '.git')) await this.runtime.file(app, 'remove', '.git');
        await new IsolatedTarExtractor(this.runtime).extract({ tarballPath: archive, targetDir: target });
        if (ownEnv !== null) await this.runtime.file(app, 'write', '.env', { content: ownEnv });
        await mkdir(join(this.runtime.root, 'logs', app.slug), { recursive: true, mode: 0o700 });
        await writeFile(meta, JSON.stringify({ commitHash, tracked }), { mode: 0o600 });
        return { commitHash, commitMsg, changed: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'repository fetch failed';
        const secrets = auth.accessToken ? [auth.accessToken, encodeURIComponent(auth.accessToken), Buffer.from(`x-access-token:${auth.accessToken}`).toString('base64')] : [];
        throw new Error(secrets.reduce((text, secret) => text.split(secret).join('***'), message));
      } finally { await rm(staging, { recursive: true, force: true }); }
    });
  }
}
