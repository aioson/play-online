import type { DockerCommandRunner } from './types.js';

export async function inspectDockerNetwork(
  runner: DockerCommandRunner,
  networkName: string,
): Promise<{ ok: true } | { ok: false; detail: string }> {
  try {
    await runner.run(['network', 'inspect', networkName], { timeoutMs: 10_000 });
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: describeError(err) };
  }
}

export async function ensureDockerNetwork(
  runner: DockerCommandRunner,
  networkName: string,
): Promise<{ ok: true; created: boolean } | { ok: false; detail: string }> {
  const existing = await inspectDockerNetwork(runner, networkName);
  if (existing.ok) return { ok: true, created: false };

  try {
    await runner.run(['network', 'create', networkName], { timeoutMs: 15_000 });
    return { ok: true, created: true };
  } catch (err) {
    return { ok: false, detail: describeError(err) };
  }
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
