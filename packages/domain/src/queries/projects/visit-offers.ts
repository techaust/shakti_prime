import { DomainError, ThreadVisitOffersDto, ThreadVisitOffersInput } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'entityIds'>;

/** The most offers of one chat the conversation shows: the newest three. */
const OFFERS_SHOWN = 3;

/**
 * The visit times the WhatsApp assistant offered on one chat (J9, docs/03-roadmap-appendix/
 * phase4.md §8.2), as the conversation shows them beside the assistant's draft: the newest three
 * offers, newest first, each time by its place, and which one the customer picked with the state
 * of the visit it made. Read as the caller under row security: whoever reads the chat reads its
 * offers; the project's number and the visit's state only when the caller reads them too.
 */
export async function listThreadVisitOffers(
  ctx: Ctx,
  rawInput: unknown,
): Promise<ThreadVisitOffersDto> {
  const input = parseQueryInput(ThreadVisitOffersInput, rawInput, 'projects.visit.offers');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const o = schema.visitOffers;
  const batches = await ctx.tx
    .selectDistinct({ batchId: o.batchId, createdAt: o.createdAt })
    .from(o)
    .where(and(eq(o.threadId, input.threadId), eq(o.entityId, input.entityId)))
    .orderBy(desc(o.createdAt), desc(o.batchId))
    .limit(OFFERS_SHOWN);
  if (batches.length === 0) return { offers: [] };
  const p = schema.projects;
  const s = schema.scheduleSlots;
  const rows = await ctx.tx
    .select({
      id: o.id,
      batchId: o.batchId,
      position: o.position,
      projectId: o.projectId,
      projectNo: p.projectNo,
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      offeredAt: o.createdAt,
      expiresAt: o.expiresAt,
      chosenAt: o.chosenAt,
      slotId: o.slotId,
      slotState: s.state,
    })
    .from(o)
    .leftJoin(p, eq(p.id, o.projectId))
    .leftJoin(s, eq(s.id, o.slotId))
    .where(
      inArray(
        o.batchId,
        batches.map((b) => b.batchId),
      ),
    )
    .orderBy(desc(o.createdAt), o.batchId, o.position);
  return ThreadVisitOffersDto.parse({
    offers: rows.map((r) => ({
      ...r,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      offeredAt: r.offeredAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      chosenAt: r.chosenAt?.toISOString() ?? null,
    })),
  });
}
