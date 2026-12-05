// Sends `agents.eval_failed` to Sentry for each agent whose live eval failed on a nightly or
// dispatched run of the `agent-evals` workflow (G6, docs/runs/phase6/g6-phase6-exit.md point 4):
// `pnpm --filter web exec tsx scripts/eval-alert.ts <agent>…`, from the workflow's job `alert`
// only, with the owner's repository secret SENTRY_DSN. One event per agent, with the message
// `agents.eval_failed`, the fingerprint `[name, agent]`, the environment `ci`, and the fields
// `agent` and `run` (the run's id): never a line of a log, a prompt or an answer. An agent name the
// workflow does not run is sent as `setup`, as is the run failing before the evals (no key, a failed
// install). It uses `@sentry/nextjs`'s server API with the options of `sentry-options.ts`, so the
// scrubber applies. Without SENTRY_DSN it writes a notice and ends; the run stays failed either way.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SENTRY_FLUSH_MS } from '../src/observability/sentry-on';
import { sentryInitOptions } from '../src/observability/sentry-options';

/** The agents the workflow's loop runs, by their script's name, and the failure before them. */
export const EVAL_AGENTS = [
  'triage',
  'copilot',
  'concierge',
  'sizing',
  'orchestrator',
  'chief',
  'command',
  'setup',
] as const;
export type EvalAgent = (typeof EVAL_AGENTS)[number];

const ALERT = 'agents.eval_failed';

/** The agents named on the command line, each once, anything unknown read as `setup`. */
export function failedAgents(args: readonly string[]): EvalAgent[] {
  const named = args.map((arg): EvalAgent =>
    (EVAL_AGENTS as readonly string[]).includes(arg) ? (arg as EvalAgent) : 'setup',
  );
  const agents = named.length === 0 ? ['setup' as const] : named;
  return [...new Set(agents)];
}

/** What the sender needs of Sentry: its server API's three calls. */
export interface SentryApi {
  init: (options: Record<string, unknown>) => unknown;
  captureMessage: (
    message: string,
    context: { level: 'error'; fingerprint: string[]; extra: Record<string, string> },
  ) => unknown;
  flush: (timeoutMs: number) => Promise<boolean>;
}

export interface EvalAlertDeps {
  env: Readonly<Record<string, string | undefined>>;
  load: () => Promise<SentryApi>;
  /** For a test: Sentry's transport, so nothing leaves the machine. */
  transport?: unknown;
  write: (line: string) => void;
}

/** Sends one event per failed agent; answers how many were sent (0 without a DSN). */
export async function sendEvalAlerts(
  args: readonly string[],
  deps: EvalAlertDeps,
): Promise<number> {
  const dsn = deps.env.SENTRY_DSN?.trim() ?? '';
  if (dsn === '') {
    deps.write(
      '::notice::The repository secret SENTRY_DSN is not set, so the failed live evals were not ' +
        'reported to Sentry. The owner adds it under Settings › Secrets and variables › Actions.',
    );
    return 0;
  }
  const options = sentryInitOptions({ dsn, release: deps.env.GITHUB_SHA, environment: 'ci' });
  if (options === undefined) return 0;
  const sentry = await deps.load();
  sentry.init({
    ...options,
    // Only the events sent here: no integration watches the process or reads its modules.
    defaultIntegrations: false,
    ...(deps.transport === undefined ? {} : { transport: deps.transport }),
  });
  const run = deps.env.GITHUB_RUN_ID?.trim() ?? '';
  const agents = failedAgents(args);
  for (const agent of agents) {
    sentry.captureMessage(ALERT, {
      level: 'error',
      fingerprint: [ALERT, agent],
      extra: { agent, run: /^\d{1,20}$/.test(run) ? run : 'unknown' },
    });
  }
  await sentry.flush(SENTRY_FLUSH_MS);
  deps.write(`Sent ${ALERT} for ${agents.join(', ')}.`);
  return agents.length;
}

const entry = process.argv[1];
if (entry !== undefined && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  await sendEvalAlerts(process.argv.slice(2), {
    env: process.env,
    load: async () => (await import('@sentry/nextjs')) as unknown as SentryApi,
    write: (line) => {
      console.warn(line);
    },
  });
}
