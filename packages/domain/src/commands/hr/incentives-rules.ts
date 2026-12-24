import {
  ArchiveIncentiveRuleInput,
  DomainError,
  IncentiveRuleDto,
  newId,
  PublishIncentiveRuleInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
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
  incentive_rules_version_unique: 'concurrent_change',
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
  async handler(ctx, { expectedVersion, ...input }) {
    const published = await publish(ctx, { ...input, archived: false });
    // Versions count up by one, and no two are the same: any other number means one came between.
    if (published.version !== (expectedVersion ?? 0) + 1) {
      throw new DomainError('conflict', 'another version was published since the form read them', {
        reason: 'incentive_rule_changed_meanwhile',
      });
    }
    return published;
  },
});

/**
 * `hr.incentive.rule.archive`: HR stops a rule from a month on, as a version that pays nothing. A
 * role and metric with no live rule has nothing to archive (`incentive_rule_missing`). People only.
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
  async handler(ctx, input) {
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
    return publish(ctx, {
      ...input,
      archived: true,
      mode: null,
      releaseOn: null,
      slabs: [],
    });
  },
});
