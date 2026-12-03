import { OrchestratorScanWorkerBody } from '@shakti/contracts';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import {
  ORCHESTRATOR_SCAN_RUN_BUDGET_MS,
  runOrchestratorScan,
} from '../../../../../../workers/orchestrator/scan';
import { ORCHESTRATOR_SCAN_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops starting projects well before this (`ORCHESTRATOR_SCAN_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The Project Orchestrator's daily scan (AG2, docs/03-roadmap-appendix/phase6.md §5,
 * docs/06-api.md §3.6). Only QStash calls it, on the schedule `orchestrator-scan-<environment>`
 * each morning; the signature, the body and the answers are `nightlyWorkerRoute`'s. The body
 * carries nothing the run reads.
 */
export const POST = nightlyWorkerRoute({
  path: ORCHESTRATOR_SCAN_PATH,
  job: 'orchestrator-scan',
  logPrefix: 'agents.orchestrator',
  body: OrchestratorScanWorkerBody,
  budgetMs: ORCHESTRATOR_SCAN_RUN_BUDGET_MS,
  run: (_body, options) => runOrchestratorScan(options),
});
