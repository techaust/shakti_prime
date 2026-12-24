import {
  ArchiveIncentiveRuleInput,
  DomainError,
  IncentiveRuleDto,
  IncentiveRulesResumedDto,
  newId,
  PublishIncentiveRuleInput,
  ResumeIncentiveRuleInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { rulesBeforeStop } from '../../hr/incentive-rule-standing';
import { readIncentiveRules } from '../../queries/hr/incentives';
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
  // Two at the same moment take the same number: the second is over a version it did not read.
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

/** Refuses a version published over one its page did not read: `published` is not the next. */
function assertNext(published: IncentiveRuleDto, expectedVersion: number | null): void {
  // Versions count up by one, and no two are the same: any other number means one came between.
  if (published.version !== (expectedVersion ?? 0) + 1) {
    throw new DomainError('conflict', 'another version was published since the page read them', {
      reason: 'incentive_rule_changed_meanwhile',
    });
  }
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
    assertNext(published, expectedVersion);
    return published;
  },
});

/**
 * `hr.incentive.rule.archive`: HR stops a rule from a month on, as a version that pays nothing. A
 * role and metric with no live rule has nothing to archive (`incentive_rule_missing`), and a stop
 * over a version the page did not read is refused as a rule published over one is. People only.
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
    const [newest] = await readIncentiveRules(ctx.tx, input);
    if (newest === undefined || newest.archived) {
      throw new DomainError('conflict', 'no live rule to archive', {
        reason: 'incentive_rule_missing',
      });
    }
    const stopped = await publish(ctx, {
      ...input,
      archived: true,
      mode: null,
      releaseOn: null,
      slabs: [],
    });
    assertNext(stopped, expectedVersion);
    return stopped;
  },
});

/**
 * `hr.incentive.rule.resume`: HR takes back the stop that is the newest version of a role and
 * metric. No version is ever changed, so what stood before the stop is published again: the rule
 * its month went by, from that month, and each that was to begin later, from its own
 * (`rulesBeforeStop()`), all of them or none. A stop whose month is over stays. People only.
 */
export const resumeIncentiveRule = defineCommand({
  name: 'hr.incentive.rule.resume',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: ResumeIncentiveRuleInput,
  output: IncentiveRulesResumedDto,
  auditFields: RULE_AUDIT_FIELDS,
  constraintReasons: RULE_REASONS,
  async handler(ctx, { expectedVersion, ...input }) {
    requireEntity(ctx, input.entityId);
    const versions = await readIncentiveRules(ctx.tx, input);
    const [stop] = versions;
    if (stop?.version !== expectedVersion || !stop.archived) {
      throw new DomainError('conflict', 'the stop is not the newest version', {
        reason: 'incentive_rule_changed_meanwhile',
      });
    }
    const rules: IncentiveRuleDto[] = [];
    // One after the other: each takes the next number, and the last to begin the highest.
    for (const { mode, releaseOn, slabs, effectiveFrom, archived } of rulesBeforeStop(
      versions,
      stop,
    )) {
      const back = await publish(ctx, {
        ...input,
        effectiveFrom,
        archived,
        mode,
        releaseOn,
        slabs,
      });
      assertNext(back, expectedVersion + rules.length);
      rules.push(back);
    }
    return { entityId: input.entityId, rules };
  },
});
