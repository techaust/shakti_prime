import { RemindVisitsInput, VisitRemindersDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { visitMilestoneValues } from '../../projects/visits';
import { readMilestoneSubject } from '../../queries/messaging/milestones';
import { requireEntity } from '../crm/opportunity-shared';
import { queueMilestone } from '../../messaging/queue-milestone';

/** The most visits one batch reminds, in one transaction. */
const BATCH = 100;

/**
 * `projects.visit.remind` (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04 and WA-01): the
 * platform's daily reminder of a company's confirmed visits starting the next day in India
 * (`app.visit_reminders_due()`, `projects.reminders.process`), one batch after another. Each goes
 * as the `visit_reminder` milestone through the milestones' own path (`queueMilestone()`,
 * `messaging.process`): once per visit and day, held and never sent while the company's template
 * is not approved, and not at all with no map, chat or consent, or for a visit moved meanwhile.
 * Its values are who comes and when (`visitMilestoneValues()`), read from the visit as it stands
 * in the same transaction. Delivery bookkeeping: no audit row (the messages and the records are
 * the trail). The platform's alone.
 */
export const remindVisits = defineCommand({
  name: 'projects.visit.remind',
  permission: 'projects.reminders.process',
  minScope: 'entity',
  alsoRequires: [{ permission: 'messaging.process', minScope: 'entity' }],
  input: RemindVisitsInput,
  output: VisitRemindersDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const due = (await ctx.tx.execute(sql`
      select slot_id::text as slot_id, project_id::text as project_id, starts_at
        from app.visit_reminders_due(${input.entityId}::smallint,
                                     ${input.after?.startsAt ?? null}::timestamptz,
                                     ${input.after?.slotId ?? null}::uuid, ${BATCH})`)) as unknown as {
      slot_id: string;
      project_id: string;
      starts_at: Date | string;
    }[];
    let queued = 0;
    let held = 0;
    let notSent = 0;
    for (const visit of due) {
      const subject = await readMilestoneSubject(ctx, {
        entityId: input.entityId,
        milestone: 'visit_reminder',
        subjectKind: 'project',
        subjectId: visit.project_id,
        threadId: null,
        slotId: visit.slot_id,
      });
      if (subject?.visit == null) {
        notSent += 1;
        continue;
      }
      const sent = await queueMilestone(ctx, {
        entityId: input.entityId,
        milestone: 'visit_reminder',
        subjectKind: 'project',
        subjectId: visit.project_id,
        threadId: null,
        values: visitMilestoneValues(subject.visit),
        requestedBy: null,
        slotId: visit.slot_id,
        // The time the values were made from: a visit moved since is not reminded of here.
        visitAt: subject.visit.startsAt.toISOString(),
        visitWho: subject.visit.who,
        visitTimes: [],
        visitIds: [],
        thisPersonOnly: false,
      });
      if (sent.outcome === 'queued') queued += 1;
      else if (sent.outcome === 'held') held += 1;
      else notSent += 1;
    }
    const last = due.at(-1);
    return {
      queued,
      held,
      notSent,
      next:
        due.length < BATCH || last === undefined
          ? null
          : { startsAt: new Date(last.starts_at).toISOString(), slotId: last.slot_id },
    };
  },
});
