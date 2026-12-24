import { createInterface } from 'node:readline/promises';
import { CleanStartRefused, refuseFirst } from './refusal';

/** Where the person types and reads. */
export interface Terminal {
  isPerson: boolean;
  say(line: string): void;
  /** Asks, and answers what was typed; nothing typed before the question counts. */
  ask(question: string): Promise<string>;
}

type Environment = Readonly<Record<string, string | undefined>>;

/**
 * What a workflow, a build, a hosted runtime, a test run or a coding agent sets for the programs it
 * starts. An agent can open a terminal of its own, so the terminal alone does not prove a person.
 * No check of a program can: the project's reference and the number in the question, which stand in
 * no file, are asked for besides.
 */
export const AUTOMATION = [
  'CI',
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'TF_BUILD',
  'BUILDKITE',
  'JENKINS_URL',
  'CODEBUILD_BUILD_ID',
  'AWS_EXECUTION_ENV',
  'AWS_LAMBDA_FUNCTION_NAME',
  'BOS_HOSTING',
  'KUBERNETES_SERVICE_HOST',
  'npm_lifecycle_event',
  'VITEST',
  'AI_AGENT',
  'CURSOR_AGENT',
  'CODEX_SANDBOX',
  'GEMINI_CLI',
] as const;
/** An assistant sets dozens of names, and new ones with each version; all of them begin so. */
const ASSISTANT = /^(CLAUDE|CCR_)/;

/** Why this may not be a person who sits at a terminal and started it; none when nothing says so. */
export function starterProblems(env: Environment, terminal: Terminal): CleanStartRefused[] {
  const problems: CleanStartRefused[] = [];
  if (!terminal.isPerson) problems.push(new CleanStartRefused('no-person'));
  const known = new Set(AUTOMATION.map((name) => name.toUpperCase()));
  const found = Object.entries(env)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([name]) => name.toUpperCase())
    .filter((name) => known.has(name) || ASSISTANT.test(name));
  if (found.length > 0) {
    const more = found.length > 5 ? ` and ${String(found.length - 5)} more` : '';
    problems.push(
      new CleanStartRefused('automated', `set here: ${found.slice(0, 5).join(', ')}${more}`),
    );
  }
  return problems;
}

export function assertPerson(env: Environment, terminal: Terminal): void {
  refuseFirst(starterProblems(env, terminal));
}

/** The terminal of this process: a person's only when both what is read and what is written are one. */
export function processTerminal(
  input: NodeJS.ReadableStream & { isTTY?: boolean } = process.stdin,
  output: NodeJS.WritableStream & { isTTY?: boolean } = process.stdout,
): Terminal {
  return {
    isPerson: input.isTTY === true && output.isTTY === true,
    say: (line) => void output.write(`${line}\n`),
    async ask(question) {
      const lines = createInterface({ input, output });
      try {
        return await new Promise<string>((resolve, reject) => {
          // Ctrl-D closes the line without an answer; Ctrl-C rejects the question.
          lines.once('close', () => {
            reject(new CleanStartRefused('stopped'));
          });
          lines.question(`${question}\n> `).then(resolve, () => {
            reject(new CleanStartRefused('stopped'));
          });
        });
      } finally {
        lines.close();
      }
    },
  };
}
