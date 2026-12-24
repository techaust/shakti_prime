import { DomainError, type ChangedMeanwhile, type ChangedThing } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { CommandContext } from './context';

/**
 * The refusal of a save made from a page that is no longer true: who changed the setting, and what.
 * The names are read as the caller, under row security, and only a person has one: a worker or the
 * seed is nobody to ask.
 */
export async function changedMeanwhile(
  ctx: CommandContext,
  reason: string,
  by: readonly (string | null | undefined)[],
  things: readonly ChangedThing[],
): Promise<DomainError> {
  const p = schema.principals;
  const self = by.includes(ctx.principal.id);
  const others = [...new Set(by)].filter((id) => id != null && id !== ctx.principal.id);
  const people =
    others.length === 0
      ? []
      : await ctx.tx
          .select({ name: p.displayName })
          .from(p)
          .where(and(inArray(p.id, others as string[]), eq(p.kind, 'user')))
          .orderBy(asc(p.displayName));
  const changed: ChangedMeanwhile = { by: people.map((x) => x.name), self, things: [...things] };
  return new DomainError('conflict', `${reason}: changed since the form was opened`, {
    reason,
    changed,
  });
}
