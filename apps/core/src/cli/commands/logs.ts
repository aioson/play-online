import { join } from 'node:path';
import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';
import { followFile, readTail } from '../runners/log-tailer.js';

export default class Logs extends BaseCommand {
  static override description = 'Tail an app\'s stdout + stderr logs (PM2-managed)';

  static override args = {
    slug: Args.string({ description: 'app slug', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    stream: Flags.string({
      description: 'which stream to print',
      options: ['stdout', 'stderr', 'both'],
      default: 'both',
    }),
    bytes: Flags.integer({
      description: 'max initial bytes to show per stream (default 16384)',
      default: 16 * 1024,
    }),
    follow: Flags.boolean({
      description: 'keep printing new log lines until interrupted (Ctrl+C)',
      default: false,
      char: 'f',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Logs);
    const cfg = await this.loadCliConfig(flags);
    const logDir = join(cfg.installRoot, 'logs', args.slug);

    const streams: Array<{ name: 'stdout' | 'stderr'; path: string }> = [];
    if (flags.stream === 'both' || flags.stream === 'stdout') {
      streams.push({ name: 'stdout', path: join(logDir, 'stdout.log') });
    }
    if (flags.stream === 'both' || flags.stream === 'stderr') {
      streams.push({ name: 'stderr', path: join(logDir, 'stderr.log') });
    }

    for (const s of streams) {
      const tail = await readTail(s.path, { maxBytes: flags.bytes });
      if (streams.length > 1) this.log(`── ${s.name} ─────────────────────`);
      if (tail) this.log(tail.trimEnd());
      else this.log(`(no ${s.name} content yet)`);
    }

    if (!flags.follow) return;

    if (streams.length > 1) this.log('\n── follow ──────────────────────');
    const abort = new AbortController();
    const onSigint = () => abort.abort();
    process.once('SIGINT', onSigint);
    try {
      await Promise.all(
        streams.map((s) =>
          followFile(s.path, {
            onChunk: (chunk) => process.stdout.write(streams.length > 1 ? prefixLines(s.name, chunk) : chunk),
            signal: abort.signal,
          }),
        ),
      );
    } finally {
      process.off('SIGINT', onSigint);
    }
  }
}

function prefixLines(name: string, chunk: string): string {
  return chunk
    .split('\n')
    .map((line, i, arr) => (i === arr.length - 1 && line === '' ? '' : `[${name}] ${line}`))
    .join('\n');
}
