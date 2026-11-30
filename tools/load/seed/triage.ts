// The Triage agent during the volume (review finding 3): every lead the volume makes sends
// `crm.lead.created`, and each one would start a Triage run against the company's daily spend cap.
// The seed switches Triage off in the load companies with the agents' own kill switch
// (`agents.killswitch.set`, as Admin › Agents does) before it writes, records which companies it
// switched off in its state, and switches them on again afterwards: at once on a developer
// machine, where no queue delivers the events later, and on staging only once staging's queue has
// delivered every `crm.lead.created` of the volume, so no load lead reaches Triage after the
// switch is back on. A company whose Triage was already off is left as it was.
import type { Principal } from '../../../packages/contracts/src/index';
import {
  executeCommand,
  executeQuery,
  loadAgentSettings,
  readOutboxHealth,
  setKillSwitch,
} from '../../../packages/domain/src/index';
import { SEED_OPTIONS } from './options';
import type { LoadState } from './state';

const TRIAGE = 'agent:triage';
const LEAD_CREATED = 'crm.lead.created';

export interface TriageDeps {
  operator: Principal;
  kind: 'local' | 'staging';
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

/** The `crm.lead.created` events still waiting for staging's queue. */
async function leadEventsWaiting(operator: Principal): Promise<number> {
  const health = await executeQuery(operator, {}, (ctx) => readOutboxHealth(ctx, {}), {
    name: 'loadSeed.outbox',
  });
  return health.byType.find((t) => t.type === LEAD_CREATED)?.pending ?? 0;
}

/**
 * Switches Triage on again where the seed switched it off. On staging it first waits, up to
 * `drainMinutes`, for the queue to deliver the volume's lead events; if they are still waiting,
 * Triage stays off and the state keeps the record, for the next `volume` to finish.
 */
export async function resumeTriage(
  deps: TriageDeps,
  state: LoadState,
  drainMinutes: number,
): Promise<void> {
  if (state.volume.triagePaused.length === 0) return;
  if (deps.kind === 'staging') {
    const until = Date.now() + drainMinutes * 60_000;
    for (;;) {
      const waiting = await leadEventsWaiting(deps.operator);
      if (waiting === 0) break;
      if (Date.now() > until) {
        deps.log(
          `${String(waiting)} new-lead events still wait for staging's queue: Triage stays off in ` +
            `companies ${state.volume.triagePaused.join(', ')}. Run volume again with --leads 0 ` +
            '--import-rows 0 once they are delivered, and it switches Triage on again.',
        );
        return;
      }
      deps.log(`${String(waiting)} new-lead events wait for staging's queue before Triage is on`);
      await new Promise((done) => setTimeout(done, 30_000));
    }
  }
  for (const entityId of [...state.volume.triagePaused]) {
    await switchTriage(deps, entityId, true);
    state.volume.triagePaused = state.volume.triagePaused.filter((id) => id !== entityId);
    deps.save();
    deps.log(`switched Triage on again in company ${String(entityId)}`);
  }
}
