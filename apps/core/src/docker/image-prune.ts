import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { APP_LABEL, appResourceNames } from './app-engine.js';
import type { DockerCommandRunner } from './types.js';

export interface DockerPrunePreview {
  reclaimableBytes: number;
  affectedImages: number;
}

export interface DockerPruneResult {
  freedBytes: number;
  removedImages: number;
}

interface ImageRow {
  ID: string;
  Repository: string;
  Tag: string;
  CreatedAt: string;
}

const APP_REPOSITORY = /^aioson-app\/([a-z0-9][a-z0-9-]*)$/;

export function appImageHistoryFile(stateDir: string, slug: string): string {
  return join(stateDir, 'apps', slug, 'images.json');
}

export function previousAppImage(slug: string): string {
  return appResourceNames(slug).imageRepository + ':previous';
}

function jsonLines<T>(text: string): T[] {
  return text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as T);
}

function dockerBytes(size: string): number {
  const match = /^([\d.]+)([kMGT]?B)$/.exec(size);
  const powers = ['B', 'kB', 'MB', 'GB', 'TB'];
  if (!match) throw new Error('invalid Docker disk usage size');
  return Math.round(Number(match[1]) * 1000 ** powers.indexOf(match[2]!));
}

export class DockerImagePruner {
  constructor(private readonly docker: DockerCommandRunner, private readonly stateDir: string) {}

  /** Call with the VPS operation lock held so no image is between build and activation. */
  async prune(): Promise<DockerPruneResult> {
    const before = await this.diskUsage();
    const { stdout } = await this.docker.run([
      'image', 'ls', '--no-trunc', '--filter', 'label=' + APP_LABEL, '--format', '{{json .}}',
    ]);
    const candidates = new Map<string, ImageRow[]>();
    for (const row of jsonLines<ImageRow>(stdout)) {
      const rows = candidates.get(row.ID) ?? [];
      rows.push(row);
      candidates.set(row.ID, rows);
    }
    const protectedIds = await this.protectedImages([...candidates.values()].flat());
    for (const [id, rows] of candidates) {
      // An alias outside the app namespace is somebody else's image.
      if (protectedIds.has(id) || rows.some((row) => !APP_REPOSITORY.test(row.Repository) && row.Repository !== '<none>')) continue;
      for (const row of rows) {
        const ref = row.Tag === '<none>' ? id : row.Repository + ':' + row.Tag;
        await this.docker.run(['image', 'rm', '--no-prune', ref]);
      }
    }
    // Keep fresh cache for another publish. Docker protects cache in use.
    await this.docker.run(['builder', 'prune', '--all', '--force', '--filter', 'until=24h'], { timeoutMs: 120_000 });
    const after = await this.diskUsage();
    return {
      freedBytes: Math.max(0, before.bytes - after.bytes),
      removedImages: Math.max(0, before.images - after.images),
    };
  }

  private async protectedImages(rows: ImageRow[]): Promise<Set<string>> {
    const { stdout } = await this.docker.run(['ps', '-aq', '--no-trunc']);
    const containers = stdout.trim().split(/\s+/).filter(Boolean);
    const protectedIds = new Set<string>();
    for (let index = 0; index < containers.length; index += 100) {
      const inspected = await this.docker.run([
        'container', 'inspect', '--format', '{{.Image}}', ...containers.slice(index, index + 100),
      ]);
      for (const id of inspected.stdout.trim().split(/\s+/).filter(Boolean)) protectedIds.add(id);
    }
    const repositories = new Map<string, ImageRow[]>();
    for (const row of rows) {
      if (!APP_REPOSITORY.test(row.Repository)) continue;
      const repoRows = repositories.get(row.Repository) ?? [];
      repoRows.push(row);
      repositories.set(row.Repository, repoRows);
    }
    for (const [repo, repoRows] of repositories) {
      const slug = APP_REPOSITORY.exec(repo)![1]!;
      const history = await this.readHistory(slug);
      const retained = repoRows.filter((row) =>
        row.Tag === 'previous' || history.includes(repo + ':' + row.Tag),
      );
      if (retained.length === 0 && history.length === 0 && repoRows.some((row) => protectedIds.has(row.ID))) {
        // Older Catalog/Repository installations did not record the previous
        // deployment. Keep the newest unused image until the next successful swap.
        const previous = repoRows.filter((row) => !protectedIds.has(row.ID))
          .sort((a, b) => b.CreatedAt.localeCompare(a.CreatedAt))[0];
        if (previous) retained.push(previous);
      }
      for (const row of retained) protectedIds.add(row.ID);
    }
    return protectedIds;
  }

  private async readHistory(slug: string): Promise<string[]> {
    try {
      const info = JSON.parse(await readFile(appImageHistoryFile(this.stateDir, slug), 'utf8')) as {
        current?: string | null;
        previous?: string | null;
      };
      return [info.current, info.previous].filter((ref): ref is string => typeof ref === 'string');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
  }

  private async diskUsage(): Promise<{ bytes: number; images: number }> {
    const { stdout } = await this.docker.run(['system', 'df', '--format', '{{json .}}']);
    const rows = jsonLines<{ Type: string; Size: string; TotalCount: string }>(stdout);
    const images = rows.find((row) => row.Type === 'Images');
    const cache = rows.find((row) => row.Type === 'Build Cache');
    if (!images || !cache) throw new Error('Docker did not report image and build cache usage');
    return { bytes: dockerBytes(images.Size) + dockerBytes(cache.Size), images: Number(images.TotalCount) };
  }
}
