import { ChiefBriefingWorkerResponse, type ChiefBriefingWorkerBody } from '@shakti/contracts';
import { istCalendarDate, runChiefBriefing, type AgentStepDeps } from '@shakti/domain';
import { aiProvider } from '../integrations/ai';
import { logger } from '../log';
import { runCompanyBatches, type CompanyBatchOptions } from './company-batches';
import { CHIEF_BRIEFING_PATH } from './qstash';

/**
 * How long one run keeps starting companies before it hands the rest to a fresh call: a company
 * is one model call of at most `AGENT_DEFAULTS.chief.totalTimeoutMs` (40 seconds) with its reads
 * and its record, so a company started within ten seconds ends inside the route's `maxDuration`
 * of 60 seconds.
 */
export const CHIEF_BRIEFING_RUN_BUDGET_MS = 10_000;

export interface ChiefBriefingOptions extends CompanyBatchOptions {
  /** The provider and clock of the agent's steps; the web runtime's provider when left out. */
  deps?: AgentStepDeps;
}

/**
 * The Chief of Staff's morning briefing (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 8),
 * called at 08:00 in India: every live company in turn (`runCompanyBatches`), each one step of the
 * agent runtime as `agent:chief` scoped to that company (`runChiefBriefing`), for the day in
 * India the schedule's call started on (`runDate`, carried by a hand-over). A company switched
 * off, without a cap, past it, with the vendor down or with its answer refused gets no briefing
 * that day; a second call that day records nothing twice.
 */
export async function runChiefBriefings(
  body: ChiefBriefingWorkerBody,
  options: ChiefBriefingOptions = {},
): Promise<ChiefBriefingWorkerResponse> {
  const now = options.now ?? Date.now;
  const runDate = body.runDate ?? istCalendarDate(new Date(now()));
  const deps: AgentStepDeps = options.deps ?? { provider: aiProvider(), logger };
  let companies = 0;
  let recorded = 0;
  const result = await runCompanyBatches(
    {
      runName: 'chief-briefing',
      logPrefix: 'agents.briefing',
      path: CHIEF_BRIEFING_PATH,
      async batch(_platform, _scope, entityId) {
        const out = await runChiefBriefing({ entityId, briefingDate: runDate }, deps);
        companies += 1;
        if (out.briefing !== undefined) recorded += 1;
        return { count: out.briefing === undefined ? 0 : 1, nextAfterId: null };
      },
    },
    { ...(body.entityId === undefined ? {} : { entityId: body.entityId }), runDate },
    options,
  );
  return ChiefBriefingWorkerResponse.parse({ companies, recorded, done: result.done });
}
