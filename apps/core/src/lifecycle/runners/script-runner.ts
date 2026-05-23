import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
  ScriptRunInput,
  ScriptRunResult,
  ScriptRunner,
} from '../ports.js';

// Thin execFile-based runner. Production usage stays on Linux VPS; on
// Windows dev we still go through execFile (no shell), and per-script we may
// need to call platform variants (`npm.cmd` etc.) — but the orchestrator
// always issues the platform-correct command via the input.
//
// Default timeout: 10 minutes — long enough for `npm ci` on a chunky app.

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1_000;

export class ExecFileScriptRunner implements ScriptRunner {
  async run(input: ScriptRunInput): Promise<ScriptRunResult> {
    const start = Date.now();
    return await new Promise<ScriptRunResult>((resolve) => {
      execFile(
        input.command,
        input.args,
        {
          cwd: input.cwd,
          env: { ...process.env, ...(input.env ?? {}) },
          timeout: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          maxBuffer: 16 * 1024 * 1024, // 16MB — enough for verbose npm output
        },
        (err, stdout, stderr) => {
          const result: ScriptRunResult = {
            exitCode: err && typeof (err as NodeJS.ErrnoException).code === 'number'
              ? Number((err as NodeJS.ErrnoException).code)
              : err
              ? 1
              : 0,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
            durationMs: Date.now() - start,
          };
          resolve(result);
        },
      );
    });
  }

  async hasPackageJson(cwd: string): Promise<boolean> {
    return existsSync(join(cwd, 'package.json'));
  }

  async hasNpmScript(cwd: string, scriptName: string): Promise<boolean> {
    const pkgPath = join(cwd, 'package.json');
    if (!existsSync(pkgPath)) return false;
    try {
      const raw = readFileSync(pkgPath, 'utf8');
      const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
      return Boolean(pkg.scripts && typeof pkg.scripts[scriptName] === 'string');
    } catch {
      return false;
    }
  }

  async hasPrismaSchema(cwd: string): Promise<boolean> {
    return existsSync(join(cwd, 'prisma', 'schema.prisma'));
  }
}
