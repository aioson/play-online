import { AppRuntimeClient } from './client.js';
import { parseEnv, type ParsedEnv } from '../lifecycle/runners/env-reader.js';
import { serialize } from '../lifecycle/runners/env-writer.js';
import type { EnvWriteInput, EnvWriter, ExtractInput, Extractor } from '../lifecycle/ports.js';
import { detectStripComponents } from '../cli/runners/tar-extractor.js';

export class AppEnvironmentStore implements EnvWriter {
  constructor(readonly runtime: AppRuntimeClient) {}
  async write(input: EnvWriteInput): Promise<void> {
    const { app, path } = await this.runtime.scope(input.path);
    await this.runtime.file(app, 'write', path, { content: serialize(input.values) });
  }
  async read(path: string): Promise<ParsedEnv | null> {
    const scope = await this.runtime.scope(path);
    if (!(await this.runtime.file(scope.app, 'exists', scope.path))) return null;
    return parseEnv(await this.runtime.file<string>(scope.app, 'read', scope.path));
  }
}

export class IsolatedTarExtractor implements Extractor {
  constructor(private readonly runtime: AppRuntimeClient) {}
  async extract(input: ExtractInput): Promise<void> {
    const scope = await this.runtime.scope(input.targetDir);
    await this.runtime.prepare(scope.app);
    const strip = await detectStripComponents(input.tarballPath);
    const token = await this.runtime.upload(scope.app, input.tarballPath);
    const result = await this.runtime.request<{ exitCode: number }>('extract', { token, strip, path: scope.path }, scope.app, { timeoutMs: 130000 });
    if (result.exitCode !== 0) throw new Error('isolated archive extraction failed');
  }
}
