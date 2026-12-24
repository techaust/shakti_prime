import {
  ArchiveIncentiveRuleInput,
  DomainError,
  IncentiveRuleDto,
  IncentiveRuleUnstoppedDto,
  newId,
  PublishIncentiveRuleInput,
  UnstopIncentiveRuleInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { beforeTheStop } from '../../hr/incentive-rule-standing';
import { requireEntity } from '../crm/opportunity-shared';
import { monthStart, one } from './incentives-shared';

// HR3 incentive rules (docs/03-roadmap-appendix/phase5.md §8.3, question 8 (a)): a company's rule
// per staff role and R1 metric, its slabs as typed rows, versioned like Phase 4's steps and FN1's
// payment terms. No rule is seeded or named: HR enters them once the company's incentive policy is
// given (HR-3). A version is published whole through `app.incentive_rule_publish()`, from this month
// in India or a later one, and never edited.

const RULE_AUDIT_FIELDS = ['bosRole', 'targetMetric', 'version', 'startsOn', 'slabCount'];

const RULE_REASONS = {
  incentive_rule_month_past: 'incentive_rule_month_past',
  // Two who publish in the same moment: the version this one would be is another's already.
  incentive_rules_version_unique: 'incentive_rule_changed_meanwhile',
};

interface Version {
  entityId: number;
  roleKey: IncentiveRuleDto['roleKey'];
  metric: IncentiveRuleDto['metric'];
  effectiveFrom: string;
  archived: boolean;
  mode: IncentiveRuleDto['mode'];
  releaseOn: IncentiveRuleDto['releaseOn'];
  slabs: IncentiveRuleDto['slabs'];
}

/** Another published or stopped the rule since the page read it. */
const changedMeanwhile = () =>
  new DomainError('conflict', 'another version was published since the page read them', {
    reason: 'incentive_rule_changed_meanwhile',
  });

/**
 * Publishes the version after the newest one the page read. Versions count up by one and no two
 * are the same, so any other number means that one came between.
 */
async function publishAfter(
  ctx: CommandContext,
  newest: number,
  v: Version,
): Promise<IncentiveRuleDto> {
  const published = await publish(ctx, v);
  if (published.version !== newest + 1) throw changedMeanwhile();
  return published;
}

async function publish(ctx: CommandContext, v: Version): Promise<IncentiveRuleDto> {
  requireEntity(ctx, v.entityId);
  const id = newId();
  const version = await one<number>(
    ctx,
    sql`select app.incentive_rule_publish(${JSON.stringify({
      id,
      entityId: v.entityId,
      roleKey: v.roleKey,
      metric: v.metric,
      archived: v.archived,
      mode: v.mode,
      releaseOn: v.releaseOn,
      effectiveFrom: monthStart(v.effectiveFrom),
      slabs: v.slabs.map((s) => ({ id: newId(), fromPct: s.fromPct, perUnit: s.perUnit })),
    })}::jsonb) as v`,
  );
  if (version === null) throw new DomainError('internal', 'a rule was published with no version');
  ctx.audit({
    aggregateType: 'incentive_rule',
    aggregateId: id,
    entityId: v.entityId,
    after: {
      bosRole: v.roleKey,
      targetMetric: v.metric,
      version,
      startsOn: monthStart(v.effectiveFrom),
      slabCount: v.slabs.length,
    },
  });
  return { id, version, ...v };
}

/**
 * `hr.incentive.rule.publish`: HR publishes a new version of the company's rule for a staff role
 * and metric, with its slabs, in force from the first day of the month named. Audited with the
 * role, metric, version, month and the number of slabs, never a rate. The form names the newest
 * version it read, and a rule published over another's since is refused
 * (`incentive_rule_changed_meanwhile`), so nobody replaces a rule they never saw. People only.
 */
export const publishIncentiveRule = defineCommand({
  name: 'hr.incentive.rule.publish',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: PublishIncentiveRuleInput,
  output: IncentiveRuleDto,
  auditFields: RULE_AUDIT_FIELDS,
  constraintReasons: RULE_REASONS,
  handler: (ctx, { expectedVersion, ...input }) =>
    publishAfter(ctx, expectedVersion ?? 0, { ...input, archived: false }),
});

/**
 * `hr.incentive.rule.archive`: HR stops a rule from a month on, as a version that pays nothing. A
 * role and metric with no live rule has nothing to archive (`incentive_rule_missing`), and a stop
 * over a version its page never read is refused (`incentive_rule_changed_meanwhile`). People only.
 */
export const archiveIncentiveRule = defineCommand({
  name: 'hr.incentive.rule.archive',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: ArchiveIncentiveRuleInput,
  output: IncentiveRuleDto,
  auditFields: RULE_AUDIT_FIELDS,
  constraintReasons: RULE_REASONS,
  async handler(ctx, { expectedVersion, ...input }) {
    requireEntity(ctx, input.entityId);
    const r = schema.incentiveRules;
    const [newest] = await ctx.tx
      .select({ archived: r.archived })
      .from(r)
      .where(
        and(
          eq(r.entityId, input.entityId),
          eq(r.roleKey, input.roleKey),
          eq(r.metric, input.metric),
        ),
      )
      .orderBy(desc(r.version))
      .limit(1);
    if (newest === undefined || newest.archived) {
      throw new DomainError('conflict', 'no live rule to archive', {
        reason: 'incentive_rule_missing',
      });
    }
    return publishAfter(ctx, expectedVersion, {
      ...input,
      archived: true,
      mode: null,
      releaseOn: null,
      slabs: [],
    });
  },
});

/**
 * `hr.incentive.rule.unstop`: HR takes back a stop, the newest version of a role and metric, by
 * publishing again what stood before it, from its month on: the rule of that month and each that
 * was to begin after it (`beforeTheStop()`), all of them or none. Over any newer version it is
 * refused (`incentive_rule_changed_meanwhile`), and from a month that is past as any rule is
 * (`incentive_rule_month_past`). People only.
 */
export const unstopIncentiveRule = defineCommand({
  name: 'hr.incentive.rule.unstop',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: UnstopIncentiveRuleInput,
  output: IncentiveRuleUnstoppedDto,
  auditFields: RULE_AUDIT_FIELDS,
  constraintReasons: RULE_REASONS,
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const { entityId, roleKey, metric } = input;
    const versions = await versionsOf(ctx, { entityId, roleKey, metric });
    const back = beforeTheStop(versions);
    const newest = Math.max(0, ...versions.map((v) => v.version));
    if (newest !== input.expectedVersion || back.length === 0) throw changedMeanwhile();
    const rules: IncentiveRuleDto[] = [];
    for (const { rule, from } of back) {
      const { id: _id, version: _version, ...values } = rule;
      rules.push(
        await publishAfter(ctx, newest + rules.length, { ...values, effectiveFrom: from }),
      );
    }
    return { entityId, rules };
  },
});

/** Every version of a company's rule for a role and metric, with its slabs. */
async function versionsOf(
  ctx: CommandContext,
  of: Pick<IncentiveRuleDto, 'entityId' | 'roleKey' | 'metric'>,
): Promise<IncentiveRuleDto[]> {
  const r = schema.incentiveRules;
  const s = schema.incentiveRuleSlabs;
  const rows = await ctx.tx
    .select()
    .from(r)
    .where(and(eq(r.entityId, of.entityId), eq(r.roleKey, of.roleKey), eq(r.metric, of.metric)));
  if (rows.length === 0) return [];
  const slabs = await ctx.tx
    .select({ ruleId: s.ruleId, fromPct: s.fromPct, perUnit: s.perUnit })
    .from(s)
    .where(
      inArray(
        s.ruleId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => ({
    ...of,
    id: row.id,
    version: row.version,
    effectiveFrom: row.effectiveFrom.slice(0, 7),
    archived: row.archived,
    mode: row.mode as IncentiveRuleDto['mode'],
    releaseOn: row.releaseOn as IncentiveRuleDto['releaseOn'],
    slabs: slabs
      .filter((slab) => slab.ruleId === row.id)
      .map(({ fromPct, perUnit }) => ({ fromPct, perUnit })),
  }));
}
