import { AppRuntimeClient, type RuntimeFrame } from './client.js';
import type { ScriptRunner, ScriptRunInput, ScriptRunResult } from '../lifecycle/ports.js';
import { parseEnv } from '../lifecycle/runners/env-reader.js';

export class IsolatedScriptRunner implements ScriptRunner {
  constructor(private readonly runtime: AppRuntimeClient) {}

  async run(input: ScriptRunInput): Promise<ScriptRunResult> {
    const { app, path } = await this.runtime.scope(input.cwd);
    if (path !== '.') throw new Error('app command working directory must be the registered app root');
    if (!this.runtime.operations.tokenFor(app.slug)) return this.runtime.operations.run(app.slug, () => this.run(input));
    await this.runtime.prepare(app);
    const env = input.env ?? (await this.runtime.file<boolean>(app, 'exists', '.env') ? parseEnv(await this.runtime.file<string>(app, 'read', '.env')).values : {});
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const onFrame = (frame: RuntimeFrame) => {
      if (typeof frame.data !== 'string') return;
      if (frame.type === 'stdout') stdout.push(Buffer.from(frame.data, 'base64'));
      if (frame.type === 'stderr') stderr.push(Buffer.from(frame.data, 'base64'));
    };
    const result = await this.runtime.request<{ exitCode: number; durationMs: number }>('run', {
      command: input.command, args: input.args, env, ...(input.timeoutMs ? { timeoutMs: input.timeoutMs } : {}),
    }, app, { onFrame, timeoutMs: (input.timeoutMs ?? 600000) + 10000 });
    return { ...result, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') };
  }

  async hasPackageJson(cwd: string): Promise<boolean> { return this.hasFile(cwd, 'package.json'); }
  async hasPrismaSchema(cwd: string): Promise<boolean> { return this.hasFile(cwd, 'prisma/schema.prisma'); }
  async hasNpmScript(cwd: string, name: string): Promise<boolean> {
    const { app } = await this.runtime.scope(cwd);
    try {
      const raw = await this.runtime.file<string>(app, 'read', 'package.json');
      const value = JSON.parse(raw) as { scripts?: Record<string, unknown> };
      return typeof value.scripts?.[name] === 'string';
    } catch (error) {
      if (error instanceof SyntaxError) return false;
      if (!(await this.hasPackageJson(cwd))) return false;
      throw error;
    }
  }
  private async hasFile(cwd: string, path: string): Promise<boolean> {
    const { app } = await this.runtime.scope(cwd);
    return this.runtime.file<boolean>(app, 'exists', path);
  }
}
