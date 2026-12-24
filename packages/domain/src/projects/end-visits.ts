import { DomainError, PROJECT_ENDED_VISIT_REASONS, type VisitsToComeDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { transition, type Actor } from '../state-machines/define-machine';
import { scheduleSlotMachine } from '../state-machines/machines/schedule-slot';
import { visitPeopleChanged } from './visit-people';

/** Every key the end of a project records on a visit it cancelled, besides ids. */
export const ENDED_VISIT_AUDIT_FIELDS = ['slotState', 'confirmedAt'] as const;

interface EndedVisitRow {
  slot_id: string;
  state_before: 'proposed' | 'confirmed';
  starts_at: Date | string;
  confirmed_at: Date | string | null;
  confirmed_by: string | null;
}

/**
 * Cancels the visits still to come of a project the calling command has just ended, in that
 * command's transaction (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). Every command that
 * ends a project calls it: `projects.project.complete` and `.cancel`, `projects.subsidy.credit` and
 * `.cancel`, and the platform's `projects.project.cancel_for_order`.
 *
 * `app.cancel_visits_of_ended_project()` finds and writes them, since the person who ends a project
 * need not schedule visits and the platform reads none; each then goes through the `schedule_slot`
 * machine. Each has its audit row, whose command says why, and the people on a confirmed one are
 * told, as when a person cancels it. The customer is told once for all of them: the last event of
 * the act lists them, since afterwards a proposed visit looks as a confirmed one does. A visit whose time has come stays as it is. It is no correction
 * of the agent that proposed a visit, so nothing here records a reversal (`recordReversal()`).
 *
 * `seen` is what the person's question said would be cancelled and told of (`visitsToCome()`); when
 * that is no longer so, the end is refused and nothing is changed. The people on them may go on no
 * other visit, so the schedule's leave worker is told of them. The function lives outside
 * `commands/` because it emits for the commands that call it (`event-emitters.test.ts`).
 */
export async function cancelVisitsToCome(
  ctx: CommandContext,
  project: { id: string; entityId: number; endedAs: keyof typeof PROJECT_ENDED_VISIT_REASONS },
  actor: Actor,
  seen: VisitsToComeDto | null = null,
): Promise<void> {
  const visits = (await ctx.tx.execute(
    sql`select slot_id::text as slot_id, state_before, starts_at, confirmed_at,
               confirmed_by::text as confirmed_by
          from app.cancel_visits_of_ended_project(${project.entityId}::smallint,
                                                  ${project.id}::uuid)`,
  )) as unknown as EndedVisitRow[];
  const told = visits.filter((visit) => visit.state_before === 'confirmed');
  if (seen !== null && (seen.toCome !== visits.length || seen.told !== told.length)) {
    throw new DomainError('conflict', 'the visits still to come changed', {
      reason: 'project_visits_changed',
    });
  }
  const reason = PROJECT_ENDED_VISIT_REASONS[project.endedAs];
  for (const visit of visits) {
    const moved = transition(
      scheduleSlotMachine,
      { state: visit.state_before, startsAt: new Date(visit.starts_at) },
      'project_end',
      { actor, now: ctx.now, params: { reason } },
    );
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: visit.slot_id,
      entityId: project.entityId,
      before: {
        slotState: visit.state_before,
        ...(visit.confirmed_at === null
          ? {}
          : {
              confirmedAt: new Date(visit.confirmed_at).toISOString(),
              confirmedById: visit.confirmed_by,
            }),
      },
      after: { slotState: moved.to },
    });
    if (visit.state_before === 'confirmed') {
      ctx.emit({
        type: 'projects.visit.cancelled',
        entityId: project.entityId,
        aggregateType: 'schedule_slot',
        aggregateId: visit.slot_id,
        payload: {
          projectId: project.id,
          cancelledBy: ctx.principal.kind === 'user' ? ctx.principal.id : null,
          visits:
            visit === told.at(-1)
              ? told.map((v) => ({
                  slotId: v.slot_id,
                  startsAt: new Date(v.starts_at).toISOString(),
                }))
              : [],
        },
      });
    }
  }
  await visitPeopleChanged(
    ctx,
    project.entityId,
    visits.map((visit) => visit.slot_id),
  );
}
