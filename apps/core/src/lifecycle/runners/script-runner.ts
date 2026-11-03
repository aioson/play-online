import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PLAY_ONLY_ENV_KEYS } from '../../pm2-wrapper/ecosystem-builder.js';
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

/**
 * The core's environment minus what belongs to the Play alone (banco-do-app,
 * RULE-bda-01). Every app command — `npm ci`, the build, `prisma migrate
 * deploy` — used to inherit the Play's own `DATABASE_URL`, so a migrate
 * without one of its own ran against the Play's database. A key the caller
 * hands in still reaches the child; one it does not, never does — and then an
 * app's `.env` fills it, because dotenv only sets what the process lacks.
 */
export function inheritedEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of PLAY_ONLY_ENV_KEYS) delete env[key];
  return env;
}

export class ExecFileScriptRunner implements ScriptRunner {
  async run(input: ScriptRunInput): Promise<ScriptRunResult> {
    const start = Date.now();
    return await new Promise<ScriptRunResult>((resolve) => {
      execFile(
        input.command,
        input.args,
        {
          cwd: input.cwd,
          env: { ...inheritedEnv(), ...(input.env ?? {}) },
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
