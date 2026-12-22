import { CmcDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq } from 'drizzle-orm';

/*
 * J11 the CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07): a PM Surya Ghar
 * installation's maintenance terms as the caller reads them, under the register's row security
 * (its project's readers).
 */

export type CmcRow = typeof schema.cmcRegister.$inferSelect;

/** A term as its strict DTO answers it. */
export function cmcDtoOf(row: CmcRow): CmcDto {
  return CmcDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    termYears: row.termYears,
    state: row.state,
    stateChangedAt: row.stateChangedAt.toISOString(),
    renewedFromId: row.renewedFromId,
    remindedYear: row.remindedYear,
  });
}

/** One term of a company as the caller reads it, or undefined. */
export async function readCmcRow(
  tx: RequestTx,
  entityId: number,
  cmcId: string,
): Promise<CmcRow | undefined> {
  const c = schema.cmcRegister;
  const [row] = await tx
    .select()
    .from(c)
    .where(and(eq(c.id, cmcId), eq(c.entityId, entityId)))
    .limit(1);
  return row;
}
