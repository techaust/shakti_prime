import { ChiefBriefingWorkerBody } from '@shakti/contracts';
import {
  CHIEF_BRIEFING_RUN_BUDGET_MS,
  runChiefBriefings,
} from '../../../../../../workers/chief-briefing';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import { CHIEF_BRIEFING_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops taking new companies well before this (`CHIEF_BRIEFING_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The Chief of Staff's morning briefing (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 8,
 * docs/06-api.md §3.6). Only QStash calls it: the schedule `chief-briefing-<environment>` at 08:00
 * in India with an empty body, and a run handing on the rest with the company it reached and the
 * day; the signature, the body and the answers are `nightlyWorkerRoute`'s.
 */
export const POST = nightlyWorkerRoute({
  path: CHIEF_BRIEFING_PATH,
  job: 'chief-briefing',
  logPrefix: 'agents.briefing',
  body: ChiefBriefingWorkerBody,
  budgetMs: CHIEF_BRIEFING_RUN_BUDGET_MS,
  run: (body, options) => runChiefBriefings(body, options),
});
