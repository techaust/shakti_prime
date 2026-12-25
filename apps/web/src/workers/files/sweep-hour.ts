import type { KeyValue } from '@shakti/domain';
import { defaultAuthDeps } from '../../auth/deps';
import { logger } from '../../log';

/**
 * When the hourly files sweep starts nothing more, after its route began. The route may last a
 * minute, a call of the store that is under way then may take its whole limit (8 seconds), and the
 * outcome is still to be written.
 */
export const SWEEPS_UNTIL_MS = 45_000;

/** A step with less time than this left has no turn at all. */
const LEAST_MS = 1_000;

/** Which steps come first the next hour, kept over a few hours that did not run. */
const FIRST_KEY = 'files:sweep:first';
const FIRST_SECONDS = 2 * 24 * 60 * 60;

export interface SweepStep<T> {
  /** How long the step may keep starting work. */
  budgetMs: number;
  run: (budgetMs: number) => Promise<T>;
}

/** What a step answered; `failed` when it threw, `no_time` when the hour ended before its turn. */
export type StepResult<T> = T | 'failed' | 'no_time';

export interface SweepHour {
  requestId: string;
  /** When the route began (`Date.now()`). */
  started: number;
  keyValue?: KeyValue;
  untilMs?: number;
}

/**
 * Runs the steps of the hourly files sweep one after the other, each with its own time and all with
 * one end, so a store that answers nothing never keeps the run from writing its outcome. A step that
 * had no turn, or less than its time, comes first the next hour; which those are is written before
 * each step, so a run that is stopped half way is gone on from too. A step that throws is logged and
 * costs the others nothing. Where the key-value store does not answer, the steps run in their order.
 */
export async function runSweepSteps<S extends Record<string, unknown>>(
  steps: { [K in keyof S]: SweepStep<S[K]> },
  hour: SweepHour,
): Promise<{ [K in keyof S]: StepResult<S[K]> }> {
  const { requestId, started } = hour;
  const keyValue = hour.keyValue ?? defaultAuthDeps().keyValue;
  const until = started + (hour.untilMs ?? SWEEPS_UNTIL_MS);
  const names = Object.keys(steps) as (keyof S & string)[];
  let first: string[] = [];
  try {
    first = (await keyValue.get(FIRST_KEY))?.split(' ') ?? [];
  } catch (error) {
    logger.log('warn', 'files.sweep_order_not_read', { requestId, error });
  }
  const order = [
    ...names.filter((name) => first.includes(name)),
    ...names.filter((name) => !first.includes(name)),
  ];
  const keep = async (next: readonly string[]) => {
    try {
      if (next.length === 0) await keyValue.del(FIRST_KEY);
      else await keyValue.set(FIRST_KEY, next.join(' '), FIRST_SECONDS);
    } catch (error) {
      logger.log('warn', 'files.sweep_order_not_kept', { requestId, error });
    }
  };
  const results: Partial<Record<keyof S, unknown>> = {};
  const short: string[] = [];
  for (const [i, name] of order.entries()) {
    const step = steps[name];
    const left = until - Date.now();
    if (left < Math.min(step.budgetMs, LEAST_MS)) {
      logger.log('warn', 'files.sweep_no_time', { requestId, step: name });
      results[name] = 'no_time';
      short.push(name);
      continue;
    }
    if (left < step.budgetMs) short.push(name);
    await keep([...short, ...order.slice(i + 1)]);
    try {
      results[name] = await step.run(Math.min(step.budgetMs, left));
    } catch (error) {
      logger.log('error', 'files.sweep_step_failed', { requestId, step: name, error });
      results[name] = 'failed';
    }
  }
  await keep(short);
  return results as { [K in keyof S]: StepResult<S[K]> };
}
