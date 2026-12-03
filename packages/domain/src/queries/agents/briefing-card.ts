import { BriefingCardDto, DomainError } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import { runChiefChecks } from '../../ai/chief/checks';
import { isPerson } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * `readBriefingCard()` (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 10): the morning card of
 * each company of the request, for a person: today's briefing in India, when the viewer reads it
 * (every grant the Chief read it with, at company scope or wider; row security decides), and the
 * checks the viewer's own grants run, read now under the viewer. A check the viewer may not run is
 * absent; the cash figure comes only with `finance.read`. Served by
 * `chief_briefings_entity_date_unique`.
 */
export async function readBriefingCard(ctx: Ctx, now: Date = new Date()): Promise<BriefingCardDto[]> {
  if (!isPerson(ctx.principal)) {
    throw new DomainError('forbidden', 'the morning card is for people');
  }
  const today = istCalendarDate(now);
  const b = schema.chiefBriefings;
  const rows = await ctx.tx
    .select({ entityId: b.entityId, narrative: b.narrative, createdAt: b.createdAt })
    .from(b)
    .where(and(inArray(b.entityId, [...ctx.entityIds]), eq(b.briefingDate, today)));
  const checks = await runChiefChecks(ctx, now);
  return ctx.entityIds.map((entityId) => {
    const row = rows.find((r) => r.entityId === entityId);
    return BriefingCardDto.parse({
      entityId,
      briefingDate: today,
      narrative:
        row === undefined
          ? null
          : { text: row.narrative, writtenAt: row.createdAt.toISOString() },
      checks: checks.filter((c) => c.entityId === entityId),
    });
  });
}
