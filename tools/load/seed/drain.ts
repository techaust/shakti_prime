// The volume's events on a developer machine. No queue and no schedule runs there, so what the
// volume leaves in the outbox would wait for the first commands of the k6 run, which would deliver
// it inside their own requests for up to ten seconds each (docs/04-architecture-appendix/load-test.md
// §6). `volume` therefore delivers it here, before it switches Triage on again. This is the one file
// of the seed that runs a publisher, and only for a database on this machine: a hosted site's
// events are its own publisher's (`options.ts`), and QStash is never called from here, whatever the
// environment names.
import { newId, type Principal } from '../../../packages/contracts/src/index';
import { executeQuery, readOutboxHealth } from '../../../packages/domain/src/index';
import { defaultAuthDeps } from '../../../apps/web/src/auth/deps';
import {
  inProcessEventPublisher,
  LOCAL_NUDGE_BUDGET_MS,
  publishOutbox,
} from '../../../apps/web/src/workers/outbox';
import {
  type DeliveryAnswer,
  type EventsWaiting,
  leftToDeliver,
  type StopSignal,
  waitForDelivery,
} from './guard';
import { LEAD_CREATED } from './triage';

export interface DrainDeps {
  operator: Principal;
  kind: 'local' | 'staging';
  log: (line: string) => void;
  stop: StopSignal;
}

/**
 * The events to deliver now in the operator's companies, and every new-lead event, one waiting for
 * its next try included, since Triage must stay off until it has been delivered. Another event
 * that failed is left to its next try, which the local site makes.
 */
async function eventsWaiting(operator: Principal): Promise<EventsWaiting> {
  const health = await executeQuery(operator, {}, (ctx) => readOutboxHealth(ctx, {}), {
    name: 'loadSeed.outbox',
  });
  const waiting: EventsWaiting = { events: 0, newLeads: 0 };
  for (const t of health.byType) {
    waiting.events += t.type === LEAD_CREATED ? t.pending : t.due;
    if (t.type === LEAD_CREATED) waiting.newLeads += t.pending;
  }
  return waiting;
}

/**
 * Delivers what waits in the outbox of a database on this machine to its workers, in this process,
 * until nothing waits, `drainMinutes` have passed or a stop is asked for, and answers which. What is
 * left then waits for the local site, and the person is told. A stop asked for before it began (while
 * the volume was written) delivers nothing, so Triage is on again soon.
 */
export async function drainLocalOutbox(
  deps: DrainDeps,
  drainMinutes: number,
): Promise<DeliveryAnswer> {
  if (deps.kind !== 'local') throw new Error('only a database on this machine is drained here');
  const { keyValue } = defaultAuthDeps();
  let delivered = 0;
  const started = performance.now();
  const before = await eventsWaiting(deps.operator);
  if (before.events === 0) return 'delivered';
  if (deps.stop.requested) {
    deps.log(leftToDeliver(before));
    return 'stopped';
  }
  deps.log(`delivering the ${String(before.events)} events that wait, with Triage off`);
  const answer = await waitForDelivery({
    waiting: async () => {
      const deadline = Date.now() + LOCAL_NUDGE_BUDGET_MS;
      const run = await publishOutbox({
        publisher: inProcessEventPublisher(keyValue, newId(), { at: deadline }),
        budgetMs: LOCAL_NUDGE_BUDGET_MS,
        keyValue,
      });
      delivered += run.published;
      return (await eventsWaiting(deps.operator)).events;
    },
    settleMs: 0,
    limitMs: drainMinutes * 60_000,
    pollMs: 1_000,
    log: (waiting) => {
      deps.log(`${String(waiting)} events still wait`);
    },
    stop: deps.stop,
  });
  const secs = (performance.now() - started) / 1000;
  deps.log(`delivered ${String(delivered)} events in ${secs.toFixed(1)} s`);
  if (answer !== 'delivered') deps.log(leftToDeliver(await eventsWaiting(deps.operator)));
  return answer;
}
