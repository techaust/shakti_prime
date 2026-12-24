import {
  ProjectRemindersWorkerResponse,
  type CmcRemindersDto,
  type VisitReminderCursor,
  type VisitRemindersDto,
} from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  remindCmc,
  remindVisits,
  settleLeaveUnavailability,
  type KeyValue,
} from '@shakti/domain';
import { defaultAuthDeps } from '../auth/deps';
import { logger } from '../log';
import { systemWorkersPrincipal } from './events/system-principal';
import { REMINDERS_FINISHED_KEY, REMINDERS_FINISHED_SECONDS } from './phase4-alerts';

/**
 * How long one reminder run keeps starting batches: a batch queues at most 100 reminders in one
 * transaction, well inside the twenty seconds left to the route's `maxDuration` of 60 seconds. A
 * run out of time answers not done, and QStash's retry (or the next day's call, for visits not yet
 * due then) reminds the rest; a visit already reminded that day is never reminded again.
 */
export const PROJECT_REMINDERS_RUN_BUDGET_MS = 40_000;

export interface ProjectRemindersOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
  /** G4: where the run keeps when it last finished; the app's store by default. */
  keyValue?: KeyValue;
}

/**
 * The daily visit reminders (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04): every
 * company in turn, as `system:workers` scoped to it, which holds the platform-only
 * `projects.reminders.process` and `messaging.process` and nothing a person's role holds. Each
 * batch of `projects.visit.remind` queues the `visit_reminder` milestone for the company's
 * confirmed visits starting the next day in India, once per visit and day, in its own transaction.
 * J11: then `projects.cmc.remind` moves the company's CMC terms due by today in India and raises
 * each year's reminder to its General Managers once. Last, `projects.unavailability.settle_leave`
 * takes off the board the leave of people whose last visit there has passed (phase5.md §6.4).
 */
export async function runProjectReminders(
  options: ProjectRemindersOptions = {},
): Promise<ProjectRemindersWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const scope = (entityId: number) =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  let queued = 0;
  let held = 0;
  let notSent = 0;
  let cmcMoved = 0;
  let cmcReminded = 0;
  let leaveSettled = 0;
  const answer = (done: boolean) =>
    ProjectRemindersWorkerResponse.parse({ queued, held, notSent, done });
  for (let entityId = 1; ; entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'projectRemindersCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    let after: VisitReminderCursor | null = null;
    for (;;) {
      if (outOfTime()) {
        logger.log('info', 'projects.reminders_stopped', { requestId, queued, held, notSent });
        return answer(false);
      }
      const batch: VisitRemindersDto = await executeCommand(
        principal,
        scope(entityId),
        remindVisits,
        {
          entityId,
          after,
        },
      );
      queued += batch.queued;
      held += batch.held;
      notSent += batch.notSent;
      if (batch.next === null) break;
      after = batch.next;
    }
    // J11 (docs/03-roadmap-appendix/phase4.md §9.1): the company's CMC terms, after its visits.
    let afterCmc: string | null = null;
    for (;;) {
      if (outOfTime()) {
        logger.log('info', 'projects.reminders_stopped', { requestId, queued, held, notSent });
        return answer(false);
      }
      const batch: CmcRemindersDto = await executeCommand(principal, scope(entityId), remindCmc, {
        entityId,
        after: afterCmc,
      });
      cmcMoved += batch.moved;
      cmcReminded += batch.reminded;
      if (batch.next === null) break;
      afterCmc = batch.next;
    }
    if (outOfTime()) {
      logger.log('info', 'projects.reminders_stopped', { requestId, queued, held, notSent });
      return answer(false);
    }
    const settled = await executeCommand(principal, scope(entityId), settleLeaveUnavailability, {
      entityId,
    });
    leaveSettled += settled.removed;
  }
  // G4 (docs/runs/phase4/g4-phase4-exit.md point 3): when the run last finished, for the hourly
  // check's `late` problem and `projects.reminders_failing`. A store that cannot keep it leaves
  // the last time standing (logged); the run itself is done.
  try {
    await (options.keyValue ?? defaultAuthDeps().keyValue).set(
      REMINDERS_FINISHED_KEY,
      new Date(now()).toISOString(),
      REMINDERS_FINISHED_SECONDS,
    );
  } catch (error) {
    logger.log('warn', 'projects.reminders_finish_not_kept', { requestId, error });
  }
  logger.log('info', 'projects.reminders_run', {
    requestId,
    queued,
    held,
    notSent,
    cmcMoved,
    cmcReminded,
    leaveSettled,
  });
  return answer(true);
}
