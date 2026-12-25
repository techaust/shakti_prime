import { BookVisitInput, ScheduleSlotDto } from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { confirmSlot, proposeSlot } from './schedule-slots';

/**
 * `projects.visit.book` (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04): a person books
 * a visit to a project's step from the board or the project, usually one of the slot finder's free
 * times, in one save. It is J5's own path run twice in one transaction: `projects.slot.propose`,
 * then `projects.slot.confirm`, each with its guard, its conflict check (a person saves over a
 * conflict only with a reason, audited with it) and its audit row. The first holds the booking to the
 * visits the form showed for the step (`seen`); the second books the very row the first made, so it
 * is given nothing seen. Confirming tells the customer (`projects.visit.booked`). No slot of its own,
 * no check of its own. People only.
 */
export const bookVisit = defineCommand({
  name: 'projects.visit.book',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  peopleOnly: true,
  input: BookVisitInput,
  output: ScheduleSlotDto,
  // The two commands it runs write their own audit rows.
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const proposed = await ctx.run(proposeSlot, input);
    // The proposal held the booking to what its form showed, or was refused for it.
    ctx.heldToPage?.();
    return ctx.run(confirmSlot, {
      entityId: proposed.entityId,
      slotId: proposed.id,
      overrideReason: input.overrideReason,
      seenClashes: input.seenClashes,
    });
  },
});
