import { SizingKindSchema, type BoardLeadDto } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { SIZING_ENGINE_VERSION } from '../../sizing/size';

/*
 * What the list, the board, the converters' board and a lead's page each read of a bounded set of
 * leads, under the caller's policies. The caller checks its own permission first.
 */

type Ctx = Pick<RequestContext, 'tx'>;

/**
 * When each lead last moved stage (`stage_moved` on its timeline, read with the lead), for the
 * card's time in stage; a lead that never moved has none and counts from when it was made.
 */
export async function stageMovesOf(ctx: Ctx, ids: readonly string[]): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map();
  const a = schema.activities;
  const rows = await ctx.tx
    .select({ id: a.opportunityId, at: sql<Date>`max(${a.createdAt})`.mapWith(a.createdAt) })
    .from(a)
    .where(and(inArray(a.opportunityId, [...ids]), eq(a.type, 'stage_moved')))
    .groupBy(a.opportunityId);
  return new Map(rows.flatMap((r) => (r.id === null ? [] : [[r.id, r.at] as const])));
}

/**
 * The size of each lead's newest sizing, read with the lead (docs/03-roadmap-appendix/phase1.md §7.3, the
 * board's follow-up): a pump's standard HP or a rooftop system's recommended kWp, from today's
 * engine only (an older engine's result has another shape), recorded by a person (SECURITY §3.3).
 */
export async function sizesOf(
  ctx: Ctx,
  ids: readonly string[],
): Promise<Map<string, NonNullable<BoardLeadDto['size']>>> {
  if (ids.length === 0) return new Map();
  const s = schema.sizings;
  const p = schema.principals;
  const rows = await ctx.tx
    .selectDistinctOn([s.opportunityId], {
      id: s.opportunityId,
      kind: s.kind,
      hp: sql<string | null>`${s.resultJson} -> 'power' ->> 'standardHp'`,
      kwp: sql<string | null>`${s.resultJson} -> 'rooftop' ->> 'recommendedKwp'`,
    })
    .from(s)
    .innerJoin(p, and(eq(p.id, s.createdBy), eq(p.kind, 'user')))
    .where(and(inArray(s.opportunityId, [...ids]), eq(s.engineVersion, SIZING_ENGINE_VERSION)))
    .orderBy(s.opportunityId, desc(s.createdAt), desc(s.id));
  const number = (value: string | null) => {
    const n = value === null ? Number.NaN : Number(value);
    return Number.isFinite(n) ? n : null;
  };
  return new Map(
    rows.map((r) => [
      r.id,
      {
        kind: SizingKindSchema.parse(r.kind),
        hp: r.kind === 'pump' ? number(r.hp) : null,
        kwp: r.kind === 'rooftop' ? number(r.kwp) : null,
      },
    ]),
  );
}
