import { DockerCommandError } from '../../src/docker/client.js';
import type { DockerCommandResult, DockerCommandRunner, DockerRunOptions } from '../../src/docker/types.js';

/** A `docker` CLI that records every call (arguments and the environment it got) and answers by rule. */
export class FakeDocker implements DockerCommandRunner {
  readonly calls: Array<{ args: string[]; env: Record<string, string> }> = [];
  private readonly rules: Array<{ match: (args: string[]) => boolean; answer: (args: string[]) => DockerCommandResult | Error }> = [];

  on(match: (args: string[]) => boolean, answer: string | Error | ((args: string[]) => DockerCommandResult | Error)): this {
    this.rules.push({ match, answer: typeof answer === 'function' ? answer : () => (answer instanceof Error ? answer : { stdout: answer, stderr: '' }) });
    return this;
  }

  async run(args: string[], opts: DockerRunOptions = {}): Promise<DockerCommandResult> {
    this.calls.push({ args, env: { ...(opts.env ?? {}) } });
    for (const rule of [...this.rules].reverse()) {
      if (!rule.match(args)) continue;
      const answer = rule.answer(args);
      if (answer instanceof Error) throw answer;
      opts.onOutput?.(answer.stdout);
      return answer;
    }
    return { stdout: '', stderr: '' };
  }

  argv(): string[][] {
    return this.calls.map((call) => call.args);
  }

  find(first: string, contains?: string): { args: string[]; env: Record<string, string> } | undefined {
    return this.calls.find((call) => call.args[0] === first && (!contains || call.args.includes(contains)));
  }
}

export const noSuch = (what = 'container') => new DockerCommandError(`Error: No such ${what}`, 1, '', `Error: No such ${what}: x`);
