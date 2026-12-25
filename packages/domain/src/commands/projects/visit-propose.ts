import { DomainError, newId, ProposeVisitInput, ScheduleSlotDto } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { findScheduleConflicts, travelFromPrevious, type VisitFact } from '../../projects/schedule';
import { visitOfferLine } from '../../projects/visits';
import { transition } from '../../state-machines/define-machine';
import { scheduleSlotMachine } from '../../state-machines/machines/schedule-slot';
import { lockPeople, overrideFor, SLOT_AUDIT_FIELDS, slotActor } from './schedule-shared';
import { lockVisitPicks, requireBoundThread, requireVisitProject, visitBusy } from './visit-shared';

const DAY_MS = 24 * 3_600_000;

/**
 * `projects.visit.propose` (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04): the WhatsApp
 * Concierge's tool records the time the chat's customer picked from its offer as a *proposed*
 * visit, proposed by the agent; a person confirms it on the board (`projects.slot.confirm`, people
 * only), so nothing is booked until then. The pick is the offer's own id, which the run found from
 * the place the customer named; the date, the time, the engineer and the project all come from the
 * offer as the tool made it, never from the customer's words. The project's picks are held first
 * (`lockVisitPicks()`), so of two at once one stands and the other finds it. It goes J5's way: the
 * `schedule_slot` machine (`choose`), the engineer's schedule held, `findScheduleConflicts()` run
 * again as things stand now (an agent never saves over a conflict), the travel from the visit
 * before, then `app.visit_offer_choose()`, which checks the offer is the bound chat's, unpicked,
 * open, its own reply sent to the customer and still naming the picked time (`visitOfferLine()`), not
 * failed, and its project still waiting, every time of the offer locked, and saves the visit and
 * the pick together. The Concierge's alone.
 */
export const proposeVisit = defineCommand({
  name: 'projects.visit.propose',
  permission: 'projects.visit.propose',
  minScope: 'own',
  input: ProposeVisitInput,
  output: ScheduleSlotDto,
  auditFields: [...SLOT_AUDIT_FIELDS],
  constraintReasons: {
    visit_offer_missing: 'visit_offer_missing',
    visit_offer_taken: 'visit_offer_taken',
    // Two picks of one offer at once: the second finds the first's (the batch's partial unique index).
    visit_offers_batch_chosen_unique: 'visit_offer_taken',
    visit_offer_lapsed: 'visit_offer_lapsed',
    visit_offer_unsent: 'visit_offer_unsent',
    visit_offer_project_closed: 'visit_project_missing',
  },
  async handler(ctx, input) {
    await requireBoundThread(ctx, input.entityId, input.threadId);
    const o = schema.visitOffers;
    const [offer] = await ctx.tx
      .select()
      .from(o)
      .where(
        and(
          eq(o.id, input.offerId),
          eq(o.threadId, input.threadId),
          eq(o.entityId, input.entityId),
        ),
      )
      .limit(1);
    if (!offer) {
      throw new DomainError('not_found', 'the offer is not of the chat', {
        reason: 'visit_offer_missing',
      });
    }
    await lockVisitPicks(ctx.tx, offer.projectId);
    const picked = await ctx.tx
      .select({ id: o.id })
      .from(o)
      .where(and(eq(o.batchId, offer.batchId), isNotNull(o.chosenAt)))
      .limit(1);
    if (picked.length > 0) {
      throw new DomainError('validation_failed', 'a time of this offer was already picked', {
        reason: 'visit_offer_taken',
      });
    }
    transition(scheduleSlotMachine, { state: null, startsAt: null }, 'choose', {
      actor: slotActor(ctx),
      now: ctx.now,
      params: { startsAt: offer.startsAt },
    });
    const project = await requireVisitProject(ctx.tx, offer.projectId);
    if (project.milestoneId !== offer.milestoneId) {
      throw new DomainError('not_found', 'the step offered is no longer the one waiting', {
        reason: 'visit_project_missing',
      });
    }
    await lockPeople(ctx.tx, [offer.engineerId]);
    const busy = await visitBusy(
      ctx.tx,
      project,
      new Date(offer.startsAt.getTime() - DAY_MS),
      new Date(offer.endsAt.getTime() + DAY_MS),
    );
    if (!busy.engineers.includes(offer.engineerId)) {
      throw new DomainError('not_found', 'the engineer offered no longer works for the company', {
        reason: 'visit_offer_lapsed',
      });
    }
    const id = newId();
    const slot: VisitFact = {
      id,
      personIds: [offer.engineerId],
      startsAt: offer.startsAt,
      endsAt: offer.endsAt,
      point: project.point,
    };
    const conflicts = findScheduleConflicts(slot, busy.facts.visits, busy.facts.away);
    // An agent never saves over a conflict: the customer is offered new times instead.
    overrideFor(ctx, conflicts, { overrideReason: null, seenClashes: [] });
    const travelMin = travelFromPrevious(slot, busy.facts.visits);
    // The line the reply sent to the customer must still hold for this pick to stand.
    const expected = visitOfferLine(offer.position, offer.startsAt);
    await ctx.tx.execute(
      sql`select app.visit_offer_choose(${offer.id}::uuid, ${id}::uuid, ${travelMin}::integer,
                                        ${expected})`,
    );
    const dto = ScheduleSlotDto.parse({
      id,
      entityId: offer.entityId,
      projectId: offer.projectId,
      milestoneId: offer.milestoneId,
      subsidyStage: null,
      engineerId: offer.engineerId,
      crewId: null,
      startsAt: offer.startsAt.toISOString(),
      endsAt: offer.endsAt.toISOString(),
      travelMin,
      state: 'proposed',
      proposedBy: ctx.principal.id,
      confirmedAt: null,
      confirmedBy: null,
      doneAt: null,
      doneBy: null,
      doneNote: null,
      cancelReason: null,
      overrideReason: null,
      conflicts: [],
    });
    ctx.audit({
      aggregateType: 'schedule_slot',
      aggregateId: id,
      entityId: offer.entityId,
      after: {
        slotState: dto.state,
        startsAt: dto.startsAt,
        endsAt: dto.endsAt,
        travelMin: dto.travelMin,
        engineerId: dto.engineerId,
        crewId: null,
        overrideReason: null,
        conflicts: [],
        projectId: dto.projectId,
        milestoneId: dto.milestoneId,
        offerId: offer.id,
      },
    });
    return dto;
  },
});
