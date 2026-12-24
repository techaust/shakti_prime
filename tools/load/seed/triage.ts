// The Triage agent during the volume (review finding 3): every lead the volume makes sends
// `crm.lead.created`, and each one would start a Triage run against the company's daily spend cap.
// The seed switches Triage off in the load companies with the agents' own kill switch
// (`agents.killswitch.set`, as Admin › Agents does) before it writes, records which companies it
// switched off in its state, and switches them on again afterwards, whatever ends the writes
// (`guard.ts`): on a developer machine once its events have been delivered there (`drain.ts`), and on
// the hosted site once no `crm.lead.created` has waited in the outbox for `SETTLE_MINUTES`, or at the
// time limit, past which it is switched on anyway and the person is told. A company whose Triage
// was already off is left as it was.
import type { Principal } from '../../../packages/contracts/src/index';
import {
  executeCommand,
  executeQuery,
  loadAgentSettings,
  readOutboxHealth,
  setKillSwitch,
} from '../../../packages/domain/src/index';
import { waitForDelivery } from './guard';
import { SEED_OPTIONS } from './options';
import type { LoadState } from './state';

const TRIAGE = 'agent:triage';
export const LEAD_CREATED = 'crm.lead.created';

export interface TriageDeps {
  operator: Principal;
  kind: 'local' | 'hosted';
  log: (line: string) => void;
  save: () => void;
}

/** Whether Triage's own switch is on in a company. */
async function triageOn(operator: Principal, entityId: number): Promise<boolean> {
  const settings = await executeQuery(
    operator,
    { entityIds: [entityId] },
    (ctx) => loadAgentSettings(ctx),
    { name: 'loadSeed.agents' },
  );
  return settings.agents.find((a) => a.agent === TRIAGE)?.enabled ?? true;
}

async function switchTriage(deps: TriageDeps, entityId: number, enabled: boolean): Promise<void> {
  await executeCommand(
    deps.operator,
    { entityIds: [entityId] },
    setKillSwitch,
    { agent: TRIAGE, entityId, enabled },
    SEED_OPTIONS,
  );
}

/** Switches Triage off in each company where it is on, and records it. */
export async function pauseTriage(
  deps: TriageDeps,
  state: LoadState,
  entityIds: readonly number[],
): Promise<void> {
  for (const entityId of entityIds) {
    if (state.volume.triagePaused.includes(entityId)) continue;
    if (!(await triageOn(deps.operator, entityId))) continue;
    await switchTriage(deps, entityId, false);
    state.volume.triagePaused.push(entityId);
    deps.save();
    deps.log(`switched Triage off in company ${String(entityId)} for the volume`);
  }
}

/** The `crm.lead.created` events still waiting for the hosted site's queue. */
async function leadEventsWaiting(operator: Principal): Promise<number> {
  const health = await executeQuery(operator, {}, (ctx) => readOutboxHealth(ctx, {}), {
    name: 'loadSeed.outbox',
  });
  return health.byType.find((t) => t.type === LEAD_CREATED)?.pending ?? 0;
}

/**
 * How long the outbox must show no waiting lead event before Triage is on again: the publisher
 * marks an event published when it hands it to QStash, not when the event route has run it, and
 * QStash delivers and retries for some minutes after (re-check finding A).
 */
export const SETTLE_MINUTES = 15;

/**
 * Switches Triage on again where the seed switched it off. On the hosted site it first waits until no
 * `crm.lead.created` has waited in the outbox for `SETTLE_MINUTES`, for at most `drainMinutes`;
 * past that, Triage is switched on anyway and the person is told that load leads still in the
 * queue may reach it.
 */
export async function resumeTriage(
  deps: TriageDeps,
  state: LoadState,
  drainMinutes: number,
): Promise<void> {
  if (state.volume.triagePaused.length === 0) return;
  if (deps.kind === 'hosted') {
    const answer = await waitForDelivery({
      waiting: () => leadEventsWaiting(deps.operator),
      settleMs: SETTLE_MINUTES * 60_000,
      limitMs: Math.max(drainMinutes, SETTLE_MINUTES) * 60_000,
      pollMs: 30_000,
      log: (waiting) => {
        deps.log(
          `${String(waiting)} new-lead events wait for the hosted site's queue before Triage is on`,
        );
      },
    });
    if (answer === 'timed_out') {
      deps.log(
        `After ${String(drainMinutes)} minutes new-lead events still wait for the hosted site's queue: ` +
          'Triage is switched on anyway, and the load leads still in the queue may reach it and ' +
          'use its daily spending limit.',
      );
    }
  }
  for (const entityId of [...state.volume.triagePaused]) {
    await switchTriage(deps, entityId, true);
    state.volume.triagePaused = state.volume.triagePaused.filter((id) => id !== entityId);
    deps.save();
    deps.log(`switched Triage on again in company ${String(entityId)}`);
  }
}
