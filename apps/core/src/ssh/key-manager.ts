import { execFile } from 'node:child_process';
import { readFile, mkdir, chmod, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { PrismaClient } from '@prisma/client';

const execFileAsync = promisify(execFile);

const SSH_DIR = 'ssh';
const KEY_NAME = 'id_ed25519';

export interface SshKeyInfo {
  publicKey: string;
  fingerprint: string;
  keyPath: string;
}

export class SshKeyManager {
  constructor(private readonly prisma: PrismaClient) {}

  getSshDir(rootDir: string): string {
    return join(rootDir, SSH_DIR);
  }

  getKeyPath(rootDir: string): string {
    return join(rootDir, SSH_DIR, KEY_NAME);
  }

  async ensureKeyPair(rootDir: string): Promise<SshKeyInfo> {
    const existing = await this.getPublicKey(rootDir);
    if (existing) return existing;
    return this.generateKeyPair(rootDir);
  }

  async getPublicKey(rootDir: string): Promise<SshKeyInfo | null> {
    const pubPath = `${this.getKeyPath(rootDir)}.pub`;
    try {
      await stat(pubPath);
    } catch {
      return null;
    }

    const publicKey = (await readFile(pubPath, 'utf8')).trim();
    const row = await this.prisma.sshKeyPair.findFirst();
    const fingerprint = row?.fingerprint ?? await this.computeFingerprint(pubPath);

    return { publicKey, fingerprint, keyPath: this.getKeyPath(rootDir) };
  }

  async regenerateKeyPair(rootDir: string): Promise<SshKeyInfo> {
    const keyPath = this.getKeyPath(rootDir);
    const { rm } = await import('node:fs/promises');
    await rm(keyPath, { force: true });
    await rm(`${keyPath}.pub`, { force: true });
    await this.prisma.sshKeyPair.deleteMany();
    return this.generateKeyPair(rootDir);
  }

  private async generateKeyPair(rootDir: string): Promise<SshKeyInfo> {
    const sshDir = this.getSshDir(rootDir);
    await mkdir(sshDir, { recursive: true });

    const keyPath = this.getKeyPath(rootDir);

    await execFileAsync('ssh-keygen', [
      '-t', 'ed25519',
      '-N', '',
      '-f', keyPath,
      '-C', 'aioson-play-online',
    ]);

    try {
      await chmod(keyPath, 0o600);
    } catch {
      // Windows doesn't support POSIX chmod — best effort
    }

    const publicKey = (await readFile(`${keyPath}.pub`, 'utf8')).trim();
    const fingerprint = await this.computeFingerprint(`${keyPath}.pub`);

    await this.prisma.sshKeyPair.upsert({
      where: { id: BigInt(1) },
      create: { publicKey, fingerprint },
      update: { publicKey, fingerprint },
    });

    return { publicKey, fingerprint, keyPath };
  }

  private async computeFingerprint(pubKeyPath: string): Promise<string> {
    try {
      const { stdout } = await execFileAsync('ssh-keygen', ['-lf', pubKeyPath]);
      return stdout.trim().split(/\s+/)[1] ?? 'unknown';
    } catch {
      return 'unknown';
    }
  }
}
