import type { IncentiveRuleDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';

/**
 * The versions of a company's incentive rules, of one role and metric or of all, newest first in
 * each, with their slabs. Under the caller's own rights, for whoever has checked the company.
 */
export async function readIncentiveRules(
  tx: RequestTx,
  of: { entityId: number; roleKey?: string; metric?: string },
): Promise<IncentiveRuleDto[]> {
  const r = schema.incentiveRules;
  const s = schema.incentiveRuleSlabs;
  const rules = await tx
    .select()
    .from(r)
    .where(
      and(
        eq(r.entityId, of.entityId),
        of.roleKey === undefined ? undefined : eq(r.roleKey, of.roleKey),
        of.metric === undefined ? undefined : eq(r.metric, of.metric),
      ),
    )
    .orderBy(asc(r.roleKey), asc(r.metric), desc(r.version))
    .limit(500);
  const slabs =
    rules.length === 0
      ? []
      : await tx
          .select({ ruleId: s.ruleId, fromPct: s.fromPct, perUnit: s.perUnit })
          .from(s)
          .where(
            inArray(
              s.ruleId,
              rules.map((x) => x.id),
            ),
          )
          .orderBy(asc(s.fromPct));
  const pct = (v: string): string => v.replace(/\.?0+$/, '') || '0';
  return rules.map((x): IncentiveRuleDto => ({
    id: x.id,
    entityId: x.entityId,
    roleKey: x.roleKey as IncentiveRuleDto['roleKey'],
    metric: x.metric as IncentiveRuleDto['metric'],
    version: x.version,
    effectiveFrom: x.effectiveFrom.slice(0, 7),
    archived: x.archived,
    mode: x.mode as IncentiveRuleDto['mode'],
    releaseOn: x.releaseOn as IncentiveRuleDto['releaseOn'],
    slabs: slabs
      .filter((y) => y.ruleId === x.id)
      .map((y) => ({ fromPct: pct(y.fromPct), perUnit: y.perUnit })),
  }));
}
