import { DomainError, type ChangedMeanwhile, type ChangedThing } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, desc, eq, exists, gte, inArray, sql } from 'drizzle-orm';
import { canonicalJson } from '../idempotency/hash';
import type { CommandContext } from './context';

/*
 * A setting saved as a whole sends what its form was opened on, and the command refuses the save
 * when that is no longer how the setting stands: what another person saved meanwhile is never put
 * back. The refusal carries who changed it and what (`ChangedMeanwhile`), for the page to say.
 */

/**
 * Holds one setting for the rest of the transaction, so that two people who save it at the same
 * moment are put in turn: the second sees what the first wrote and is told of it. Taken before the
 * setting is read. A row lock is not enough where a save writes new rows, since the second waits
 * for the old ones and never sees the new.
 */
export async function lockSetting(
  ctx: CommandContext,
  setting: string,
  /** Which one: the company (null for all), then the business line or the step. */
  ...of: readonly (string | number | null)[]
): Promise<void> {
  const name = [setting, ...of.map((part) => part ?? 'all')].join(':');
  await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`);
}

/**
 * What differs between the list a form was opened on and the list as it is, both in their order:
 * the rows that went (as the form named them), came and changed, and `order` when those in both
 * stand in another order. Empty when the two say the same.
 */
export function changedRows<T>(
  opened: readonly T[],
  live: readonly T[],
  {
    id,
    same,
    called,
  }: {
    /** What makes two rows the same thing. */
    id: (row: T) => string;
    /** Whether that thing is as it was. */
    same: (a: T, b: T) => boolean;
    called: (row: T) => Pick<ChangedThing, 'name' | 'field'>;
  },
): ChangedThing[] {
  const now = new Map(live.map((row) => [id(row), row]));
  const then = new Set(opened.map(id));
  const things: ChangedThing[] = [];
  for (const row of opened) {
    const other = now.get(id(row));
    if (other === undefined) things.push({ how: 'removed', ...called(row) });
    else if (!same(row, other)) things.push({ how: 'changed', ...called(row) });
  }
  for (const row of live) if (!then.has(id(row))) things.push({ how: 'added', ...called(row) });
  const kept = opened.map(id).filter((key) => now.has(key));
  const stand = live.map(id).filter((key) => then.has(key));
  if (kept.some((key, i) => key !== stand[i])) things.push({ how: 'order' });
  return things;
}

/** How far back the audit trail is read for who changed a setting: longer than a page stays open. */
const TRAIL_DAYS = 31;
const TRAIL_ROWS = 200;

/** Fields of records that belong together: whoever changed any of them last is meant. */
export interface TrailOf {
  ids: readonly string[];
  fields: readonly string[];
}

/**
 * Who changed each of these last, from the audit trail as the caller may read it: one person for
 * each entry, none where the trail does not tell. The record's own `updated_by` names whoever wrote
 * it last, who may only have moved it. Making a record is no change of it: that is `created_by`.
 */
export async function lastChangers(
  ctx: CommandContext,
  aggregateType: string,
  changes: readonly TrailOf[],
): Promise<string[]> {
  const ids = [...new Set(changes.flatMap((c) => c.ids))];
  if (ids.length === 0) return [];
  const a = schema.auditLogs;
  const since = new Date(ctx.now.getTime() - TRAIL_DAYS * 24 * 60 * 60 * 1000);
  const trail = await ctx.tx
    .select({ id: a.aggregateId, by: a.actorPrincipalId, before: a.beforeJson, after: a.afterJson })
    .from(a)
    .where(
      and(eq(a.aggregateType, aggregateType), inArray(a.aggregateId, ids), gte(a.createdAt, since)),
    )
    .orderBy(desc(a.createdAt), desc(a.id))
    .limit(TRAIL_ROWS);
  return changes.flatMap(({ ids: of, fields }) => {
    const row = trail.find(
      (r) =>
        r.id !== null &&
        of.includes(r.id) &&
        r.before !== null &&
        fields.some(
          (f) => canonicalJson(valueOf(r.before, f)) !== canonicalJson(valueOf(r.after, f)),
        ),
    );
    return row?.by == null ? [] : [row.by];
  });
}

const valueOf = (record: unknown, field: string): unknown =>
  typeof record === 'object' && record !== null ? (record as Record<string, unknown>)[field] : null;

/**
 * The refusal of a save made from a page that is no longer true: who changed the setting, and what.
 * A name is given only of a person with a role in a company of the request (one turned off keeps
 * theirs), read as the caller under row security; anybody else, a worker and the seed among them,
 * is no name, and the page says "Someone else".
 */
export async function changedMeanwhile(
  ctx: CommandContext,
  reason: string,
  by: readonly (string | null | undefined)[],
  things: readonly ChangedThing[],
): Promise<DomainError> {
  const p = schema.principals;
  const uer = schema.userEntityRoles;
  const self = by.includes(ctx.principal.id);
  const others = [...new Set(by)].flatMap((id) =>
    id == null || id === ctx.principal.id ? [] : [id],
  );
  const people =
    others.length === 0
      ? []
      : await ctx.tx
          .select({ name: p.displayName })
          .from(p)
          .where(
            and(
              inArray(p.id, others),
              eq(p.kind, 'user'),
              exists(
                ctx.tx
                  .select({ id: uer.id })
                  .from(uer)
                  .where(and(eq(uer.userId, p.id), inArray(uer.entityId, [...ctx.entityIds]))),
              ),
            ),
          )
          .orderBy(asc(p.displayName));
  const changed: ChangedMeanwhile = { by: people.map((x) => x.name), self, things: [...things] };
  return new DomainError('conflict', `${reason}: changed since the form was opened`, {
    reason,
    changed,
  });
}
