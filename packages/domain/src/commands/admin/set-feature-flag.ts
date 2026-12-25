import {
  DomainError,
  FeatureFlagDto,
  FILES_LEGAL_HOLD_FLAG,
  newId,
  SetFeatureFlagInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertConfigScope } from '../crm/config-scope';

async function companyName(ctx: CommandContext, entityId: number): Promise<string | null> {
  const e = schema.entities;
  const [company] = await ctx.tx
    .select({ name: e.brandName })
    .from(e)
    .where(eq(e.id, entityId))
    .limit(1);
  return company?.name ?? null;
}

/**
 * `admin.flag.set` (docs/03-roadmap-appendix/phase4.md §6.4): switches a feature on or off for the
 * group (`entityId` null, only in a request for every active company, ADR 0016) or for one company of
 * the request, whose row then wins for that company.
 * A row is switched, never deleted, so the audit trail keeps every change. The legal hold on files
 * is told to nobody but an Executive: its row of the trail is of no company, which only they read,
 * and says which company it is for.
 */
export const setFeatureFlag = defineCommand({
  name: 'admin.flag.set',
  permission: 'admin.flags.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetFeatureFlagInput,
  output: FeatureFlagDto,
  auditFields: ['feature', 'enabled', 'forCompany'],
  async handler(ctx, input) {
    await assertConfigScope(ctx, input.entityId);
    const f = schema.featureFlags;
    const where = and(
      eq(f.key, input.key),
      input.entityId === null ? isNull(f.entityId) : eq(f.entityId, input.entityId),
    );
    const [before] = await ctx.tx
      .select({ id: f.id, enabled: f.enabled })
      .from(f)
      .where(where)
      .limit(1)
      .for('update');
    const [row] =
      before === undefined
        ? await ctx.tx
            .insert(f)
            .values({
              id: newId(),
              key: input.key,
              entityId: input.entityId,
              enabled: input.enabled,
              createdBy: ctx.principal.id,
              updatedBy: ctx.principal.id,
            })
            .returning()
        : await ctx.tx
            .update(f)
            .set({ enabled: input.enabled, updatedBy: ctx.principal.id })
            .where(eq(f.id, before.id))
            .returning();
    if (!row) throw new DomainError('internal', 'feature flag write returned no row');
    const hold = row.key === FILES_LEGAL_HOLD_FLAG;
    const forCompany = hold && row.entityId !== null ? await companyName(ctx, row.entityId) : null;
    ctx.audit({
      aggregateType: 'feature_flag',
      aggregateId: row.id,
      entityId: hold ? null : row.entityId,
      // The key, so the Activity log says which feature it was.
      before: before === undefined ? null : { feature: row.key, enabled: before.enabled },
      after: {
        feature: row.key,
        enabled: row.enabled,
        ...(forCompany === null ? {} : { forCompany }),
      },
    });
    return {
      id: row.id,
      key: row.key,
      entityId: row.entityId,
      enabled: row.enabled,
      updatedAt: row.updatedAt.toISOString(),
    };
  },
});
