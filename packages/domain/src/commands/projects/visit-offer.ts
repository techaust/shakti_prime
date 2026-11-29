import {
  DomainError,
  newId,
  OfferVisitInput,
  VisitOfferDto,
  VisitOffersDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { defineCommand } from '../../command/define-command';
import { addDays, istDay, istMidnight, suggestSlots } from '../../projects/schedule';
import { pickVisitOffers } from '../../projects/visits';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireBoundThread, requireVisitProject, visitBusy } from './visit-shared';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type OfferRow = typeof schema.visitOffers.$inferSelect;

export function visitOfferDto(row: OfferRow): VisitOfferDto {
  return VisitOfferDto.parse({
    id: row.id,
    entityId: row.entityId,
    threadId: row.threadId,
    projectId: row.projectId,
    milestoneId: row.milestoneId,
    batchId: row.batchId,
    position: row.position,
    engineerId: row.engineerId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    chosenAt: row.chosenAt?.toISOString() ?? null,
    slotId: row.slotId,
  });
}

/**
 * `projects.visit.offer` (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04): the WhatsApp
 * Concierge's tool asks J5's slot finder (`suggestSlots()`) for free times of the company's Field
 * Engineers for the current step of a project of the chat's own customer, from the next day in
 * India over `AGENT_DEFAULTS.concierge.visitOffer.days`, and keeps up to three
 * (`pickVisitOffers()`) as one offer the customer picks from by place. Only for the chat the run is
 * bound to (`visit_thread_unbound` otherwise), and only a project the chat's customer has in the
 * chat's company, in progress, whose current step has no visit yet (`visit_project_missing`). It
 * books nothing: the customer's pick becomes a proposed visit (`projects.visit.propose`), which a
 * person confirms. The Concierge's alone (`projects.visit.propose`, agent-only).
 */
export const offerVisit = defineCommand({
  name: 'projects.visit.offer',
  permission: 'projects.visit.propose',
  minScope: 'own',
  input: OfferVisitInput,
  output: VisitOffersDto,
  auditFields: ['offeredTimes'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    await requireBoundThread(ctx, input.entityId, input.threadId);
    const project = await requireVisitProject(ctx.tx, input.projectId);
    const d = AGENT_DEFAULTS.concierge.visitOffer;
    const firstDay = addDays(istDay(ctx.now), 1);
    const from = istMidnight(firstDay);
    const to = new Date(from.getTime() + d.days * DAY_MS);
    const busy = await visitBusy(
      ctx.tx,
      project.projectId,
      new Date(from.getTime() - DAY_MS),
      new Date(to.getTime() + DAY_MS),
    );
    const picked = pickVisitOffers(
      suggestSlots(
        { point: project.point, durationMin: WORKSHOP_DEFAULTS.projects.visitMinutes },
        { firstDay, days: d.days },
        busy.engineers,
        busy.facts,
        { notBefore: ctx.now, limit: 50 },
      ),
    );
    if (picked.length === 0) return { batchId: null, offers: [] };
    const batchId = newId();
    const expiresAt = new Date(ctx.now.getTime() + d.expiresHours * HOUR_MS);
    const rows = await ctx.tx
      .insert(schema.visitOffers)
      .values(
        picked.map((s, i) => ({
          id: newId(),
          entityId: input.entityId,
          threadId: input.threadId,
          projectId: project.projectId,
          milestoneId: project.milestoneId,
          batchId,
          position: i + 1,
          engineerId: s.engineerId,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          expiresAt,
          createdBy: ctx.principal.id,
          createdAt: ctx.now,
        })),
      )
      .returning();
    if (rows.length !== picked.length) {
      throw new DomainError('internal', 'offer insert returned other rows');
    }
    const offers = rows.sort((a, b) => a.position - b.position).map(visitOfferDto);
    ctx.audit({
      aggregateType: 'visit_offer',
      aggregateId: batchId,
      entityId: input.entityId,
      after: {
        projectId: project.projectId,
        milestoneId: project.milestoneId,
        offeredTimes: offers.map((o) => o.startsAt),
      },
    });
    return { batchId, offers };
  },
});
