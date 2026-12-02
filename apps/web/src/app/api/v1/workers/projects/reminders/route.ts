import { ProjectRemindersWorkerBody } from '@shakti/contracts';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import {
  PROJECT_REMINDERS_RUN_BUDGET_MS,
  runProjectReminders,
} from '../../../../../../workers/project-reminders';
import { PROJECT_REMINDERS_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops taking new batches well before this (`PROJECT_REMINDERS_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The daily visit reminders (J9, docs/03-roadmap-appendix/phase4.md §8.2, docs/06-api.md §3.6).
 * Only QStash calls it, on the schedule `project-reminders-<environment>` each evening; the
 * signature, the body and the answers are `nightlyWorkerRoute`'s. The body carries nothing the run
 * reads.
 */
export const POST = nightlyWorkerRoute({
  path: PROJECT_REMINDERS_PATH,
  job: 'project-reminders',
  logPrefix: 'projects.reminders',
  body: ProjectRemindersWorkerBody,
  budgetMs: PROJECT_REMINDERS_RUN_BUDGET_MS,
  run: (_body, options) => runProjectReminders(options),
});
