export interface DeploymentLogSink {
  create(input: { deploymentJobId: bigint; sequence: number; stream: 'system' | 'stdout' | 'stderr'; message: string }): Promise<unknown>;
}

export class DeploymentLogWriter {
  private sequence = 0;

  constructor(
    private readonly deploymentJobId: bigint,
    private readonly sink: DeploymentLogSink,
  ) {}

  async system(message: string): Promise<void> {
    await this.write('system', message);
  }

  async stdout(message: string): Promise<void> {
    await this.write('stdout', message);
  }

  async stderr(message: string): Promise<void> {
    await this.write('stderr', message);
  }

  private async write(stream: 'system' | 'stdout' | 'stderr', message: string): Promise<void> {
    this.sequence += 1;
    await this.sink.create({
      deploymentJobId: this.deploymentJobId,
      sequence: this.sequence,
      stream,
      message: redactDeploymentLogMessage(message),
    });
  }
}

export function redactDeploymentLogMessage(message: string): string {
  return message
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+(?::[^/\s@]*)?@)/gi, '$1[redacted]@')
    .replace(/\b([?&](?:access_token|auth_token|api_key|apikey|token|secret|password)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/\b((?:authorization|bearer|token|secret|password|api_key|apikey)\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s]+)/gi, '$1[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{16,}\b/g, '[redacted]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{16,}\b/g, '[redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]');
}
