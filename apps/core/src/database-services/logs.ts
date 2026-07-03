import type { DockerCommandRunner } from '../docker/index.js';
import { redactDeploymentLogMessage } from '../deploy-queue/log-writer.js';

export interface DatabaseLogLine {
  sequence: number;
  stream: 'stdout' | 'stderr';
  message: string;
}

export interface ReadDatabaseLogsResult {
  containerRef: string;
  tail: number;
  lines: DatabaseLogLine[];
}

const MAX_LOG_LINE_LENGTH = 2_000;

export class DatabaseLogReader {
  constructor(private readonly dockerRunner: DockerCommandRunner) {}

  async read(input: { containerRef: string; tail: number }): Promise<ReadDatabaseLogsResult> {
    const output = await this.dockerRunner.run(['logs', '--tail', String(input.tail), input.containerRef], {
      timeoutMs: 30_000,
    });

    return {
      containerRef: input.containerRef,
      tail: input.tail,
      lines: [
        ...toLogLines('stdout', output.stdout),
        ...toLogLines('stderr', output.stderr),
      ].map((line, index) => ({ ...line, sequence: index + 1 })),
    };
  }
}

function toLogLines(stream: 'stdout' | 'stderr', output: string): Omit<DatabaseLogLine, 'sequence'>[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => ({
      stream,
      message: redactDeploymentLogMessage(line).slice(0, MAX_LOG_LINE_LENGTH),
    }));
}
