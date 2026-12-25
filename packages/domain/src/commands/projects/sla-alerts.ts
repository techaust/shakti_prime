import {
  DomainError,
  newId,
  SlaAlertDto,
  SlaAlertInput,
  SlaDismissInput,
  SlaDismissReasonSchema,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { currentStep, stepClock, type ClockVisit } from '../../projects/sla';
import { recordReversal } from '../agents/demotion';
import { requireEntity } from '../crm/opportunity-shared';

/*
 * The alert of a late step (AG2, docs/03-roadmap-appendix/phase6.md §5, the run file's point 3):
 * the Project Orchestrator proposes it, or acts on it under Automatic, and a person may raise it
 * too; the project's owner is told (`projects.sla.alerted`, notice `project_step_late`), or the
 * company's General Managers when it has none. The person told answers it
 * (`projects.sla.dismiss`); that it was not late undoes the agent's alert. The audit rows hold ids, days and
 * codes, never an amount.
 */

type AlertRow = typeof schema.projectSlaAlerts.$inferSelect;

const DAY_MS = 86_400_000;

function alertDto(row: AlertRow): SlaAlertDto {
  return SlaAlertDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    milestoneId: row.milestoneId,
    recipientId: row.recipientId,
    daysLate: row.daysLate,
    createdAt: row.createdAt.toISOString(),
    dismissedAt: row.dismissedAt?.toISOString() ?? null,
    dismissedBy: row.dismissedBy,
    dismissReason:
      row.dismissReason === null ? null : SlaDismissReasonSchema.parse(row.dismissReason),
  });
}

/** The project's steps, in order, as the caller reads them. */
export async function projectSteps(tx: RequestTx, projectId: string) {
  const m = schema.projectMilestones;
  return tx
    .select({
      id: m.id,
      key: m.key,
      title: m.title,
      position: m.position,
      state: m.state,
      doneAt: m.doneAt,
    })
    .from(m)
    .where(eq(m.projectId, projectId))
    .orderBy(asc(m.position));
}

/** The visits of the project confirmed by a person and not cancelled, as the step clock reads them. */
export async function confirmedVisits(tx: RequestTx, projectId: string): Promise<ClockVisit[]> {
  const s = schema.scheduleSlots;
  return tx
    .select({ milestoneId: s.milestoneId, startsAt: s.startsAt })
    .from(s)
    .where(and(eq(s.projectId, projectId), eq(s.state, 'confirmed')));
}

/** When the step's latest alert was raised, as the caller reads it. */
export async function lastAlertAt(tx: RequestTx, milestoneId: string): Promise<Date | undefined> {
  const a = schema.projectSlaAlerts;
  const [row] = await tx
    .select({ createdAt: a.createdAt })
    .from(a)
    .where(eq(a.milestoneId, milestoneId))
    .orderBy(desc(a.createdAt))
    .limit(1);
  return row?.createdAt;
}

/** Whether `at` falls within the last `days` days before `now`. */
export const within = (at: Date | undefined, now: Date, days: number): boolean =>
  at !== undefined && at.getTime() > now.getTime() - days * DAY_MS;

/**
 * `projects.sla.alert` (`projects.write` for the company): the project's owner is told that its
 * current step has run past its days (`AGENT_DEFAULTS.orchestrator.stepSlaDays`), worked out again
 * here from the records (`stepClock()`). Refused, each with its reason, for a project not in
 * progress, a step that is not the current one, a step not late, and a step alerted within
 * `slaRepeatDays`. The alert is written by `app.project_sla_alert_record()`, which checks the same
 * again under a lock on the step and names the recipient from the project.
 */
export const alertLateStep = defineCommand({
  name: 'projects.sla.alert',
  permission: 'projects.write',
  minScope: 'entity',
  input: SlaAlertInput,
  output: SlaAlertDto,
  auditFields: ['daysLate', 'recipientId'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const p = schema.projects;
    const [project] = await ctx.tx
      .select({
        id: p.id,
        state: p.state,
        createdAt: p.createdAt,
        stateChangedAt: p.stateChangedAt,
      })
      .from(p)
      .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
      .limit(1);
    if (project === undefined) {
      throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
    }
    if (project.state !== 'active') {
      throw new DomainError('conflict', `project ${project.id} is ${project.state}`, {
        reason: 'sla_project_not_active',
      });
    }
    const steps = await projectSteps(ctx.tx, project.id);
    if (!steps.some((s) => s.id === input.milestoneId)) {
      throw new DomainError('not_found', 'step not found', { reason: 'milestone_missing' });
    }
    if (currentStep(steps)?.id !== input.milestoneId) {
      throw new DomainError('conflict', 'the step is not the project’s current one', {
        reason: 'sla_step_not_current',
      });
    }
    const d = AGENT_DEFAULTS.orchestrator;
    const clock = stepClock(
      project,
      steps,
      await confirmedVisits(ctx.tx, project.id),
      ctx.now,
      d.stepSlaDays,
    );
    if (!clock?.late) {
      throw new DomainError('conflict', 'the step has not run past its days', {
        reason: 'sla_step_not_late',
      });
    }
    const alreadyAlerted = () =>
      new DomainError('conflict', 'the step was raised within the repeat days', {
        reason: 'sla_alerted_recently',
      });
    if (within(await lastAlertAt(ctx.tx, input.milestoneId), ctx.now, d.slaRepeatDays)) {
      throw alreadyAlerted();
    }
    const id = newId();
    const rows = (await ctx.tx.execute(
      sql`select id from app.project_sla_alert_record(${id}::uuid, ${input.entityId}::smallint,
            ${project.id}::uuid, ${input.milestoneId}::uuid, ${clock.daysLate}::integer,
            ${d.slaRepeatDays}::integer)`,
    )) as unknown as { id: string }[];
    if (rows.length === 0) throw alreadyAlerted();
    const a = schema.projectSlaAlerts;
    const [row] = await ctx.tx.select().from(a).where(eq(a.id, id)).limit(1);
    if (row === undefined) throw new DomainError('internal', 'alert insert returned no row');
    ctx.emit({
      type: 'projects.sla.alerted',
      entityId: row.entityId,
      aggregateType: 'project_sla_alert',
      aggregateId: row.id,
      payload: { projectId: row.projectId, milestoneId: row.milestoneId },
    });
    ctx.audit({
      aggregateType: 'project_sla_alert',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { daysLate: row.daysLate, recipientId: row.recipientId },
    });
    return alertDto(row);
  },
});

/**
 * `projects.sla.dismiss` (people only): the alert of a late step answered, once, by the person it was
 * raised to or a writer of the company's projects (the update policy and the guard): it is in hand,
 * or it was not late. The second undoes an alert the Orchestrator raised on its own, which demotes
 * that action type in the company (AU1); the first is an answer and no more.
 */
export const dismissLateStep = defineCommand({
  name: 'projects.sla.dismiss',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SlaDismissInput,
  output: SlaAlertDto,
  auditFields: ['dismissReason'],
  async handler(ctx, input) {
    const row = await readAlert(ctx, input.entityId, input.alertId);
    if (row.dismissedAt !== null) {
      throw new DomainError('conflict', 'the alert was already dismissed', {
        reason: 'sla_alert_dismissed',
      });
    }
    const a = schema.projectSlaAlerts;
    const [written] = await ctx.tx
      .update(a)
      .set({
        dismissedAt: ctx.now,
        dismissedBy: ctx.principal.id,
        dismissReason: input.reason,
        updatedBy: ctx.principal.id,
      })
      .where(eq(a.id, row.id))
      .returning();
    if (written === undefined) {
      // Another dismissal took it first, waited on here, or the alert is someone else's.
      const now = await readAlert(ctx, input.entityId, input.alertId);
      if (now.dismissedAt !== null) {
        throw new DomainError('conflict', 'the alert was already dismissed', {
          reason: 'sla_alert_dismissed',
        });
      }
      throw new DomainError('forbidden', 'the alert is someone else’s', {
        reason: 'sla_dismiss_not_allowed',
      });
    }
    // "It is not late" undoes an alert the Orchestrator raised on its own, which demotes it (AU1).
    // "I am on it" says that the alert was right.
    if (input.reason === 'not_late') {
      await recordReversal(ctx, 'projects.sla.alert', written.entityId, written.id);
    }
    ctx.audit({
      aggregateType: 'project_sla_alert',
      aggregateId: written.id,
      entityId: written.entityId,
      before: { dismissReason: null },
      after: { dismissReason: written.dismissReason },
    });
    return alertDto(written);
  },
});

/**
 * The alert as the caller reads it; one of another company or unread is not found. It is not
 * locked: the update policy and the guard take a dismissal once, and a second one finds nothing
 * to change.
 */
async function readAlert(
  ctx: CommandContext,
  entityId: number,
  alertId: string,
): Promise<AlertRow> {
  requireEntity(ctx, entityId);
  const a = schema.projectSlaAlerts;
  const [row] = await ctx.tx
    .select()
    .from(a)
    .where(and(eq(a.id, alertId), eq(a.entityId, entityId)))
    .limit(1);
  if (row === undefined) {
    throw new DomainError('not_found', 'alert not found', { reason: 'sla_alert_missing' });
  }
  return row;
}
