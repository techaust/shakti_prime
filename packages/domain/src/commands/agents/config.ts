import {
  AgentConfigAsRead,
  AgentConfigDto,
  AgentSettingsAsRead,
  DomainError,
  newId,
  SaveAgentSettingsInput,
  SavedAgentSettingsDto,
  SetAgentConfigInput,
  SetKillSwitchInput,
  type AgentAutonomy,
  type AgentRoleKey,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { actionTypeOf, AGENT_ACTION_TYPES } from '../../ai/action-types';
import { lockAgentSettingsForChange } from '../../ai/config';
import { assertAsRead, type ChangedBy } from '../../command/as-read';
import { lastChangers } from '../../command/changed-meanwhile';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { moneyFromPaise } from '../../money/paise';
import { requireEntity } from '../crm/opportunity-shared';

/** A cap as the Activity log shows it: rupees, or nothing for no cap. */
const capInRupees = (paise: number | null): string | null =>
  paise === null ? null : moneyFromPaise(BigInt(paise));

type ConfigRow = typeof schema.agentConfigs.$inferSelect;

function toDto(row: ConfigRow): AgentConfigDto {
  return AgentConfigDto.parse({
    id: row.id,
    agent: row.agent,
    actionType: row.actionType,
    entityId: row.entityId,
    autonomy: row.autonomy,
    dailySpendCapPaise: row.dailySpendCapPaise,
    enabled: row.enabled,
  });
}

/**
 * A setting for the whole group needs a request for every active company, as the group's price
 * lists and GST rates do (ADR 0016); a company's setting needs that company in the request.
 */
async function assertScope(ctx: CommandContext, entityId: number | null): Promise<void> {
  if (entityId !== null) {
    requireEntity(ctx, entityId);
    return;
  }
  const covered = (await ctx.tx.execute(
    sql`select app.request_covers_group() as ok`,
  )) as unknown as { ok: boolean }[];
  if (covered[0]?.ok !== true) {
    throw new DomainError('forbidden', 'a setting for every company needs every company', {
      reason: 'agents_need_all_companies',
    });
  }
}

const isNullOr = (column: Parameters<typeof eq>[0], value: string | number | null): SQL =>
  value === null ? isNull(column) : eq(column, value);

/** The row for one agent (or every agent), action type (or every one) and company (or group). */
async function lockRow(
  ctx: CommandContext,
  key: { agent: string | null; actionType: string | null; entityId: number | null },
): Promise<ConfigRow | undefined> {
  const c = schema.agentConfigs;
  const [row] = await ctx.tx
    .select()
    .from(c)
    .where(
      and(
        isNullOr(c.agent, key.agent),
        isNullOr(c.actionType, key.actionType),
        isNullOr(c.entityId, key.entityId),
      ),
    )
    .limit(1)
    .for('update');
  return row;
}

/**
 * The row with `changes` (only the fields given; the rest keep their values), made when there was
 * none; the unique index settles a race. The change takes the settings lock of its agent, or of
 * every agent, so a decision in flight sees the setting before or after it, never half of it.
 */
export async function upsertAgentConfig(
  ctx: CommandContext,
  key: { agent: string | null; actionType: string | null; entityId: number | null },
  changes: Partial<Pick<ConfigRow, 'autonomy' | 'dailySpendCapPaise' | 'enabled'>>,
): Promise<{ before: ConfigRow | undefined; after: ConfigRow }> {
  await lockAgentSettingsForChange(ctx.tx, key.agent);
  const before = await lockRow(ctx, key);
  const c = schema.agentConfigs;
  const [after] =
    before === undefined
      ? await ctx.tx
          .insert(c)
          .values({ id: newId(), ...key, ...changes, createdBy: ctx.principal.id })
          .returning()
      : await ctx.tx
          .update(c)
          .set({ ...changes, updatedBy: ctx.principal.id })
          .where(eq(c.id, before.id))
          .returning();
  if (!after) throw new DomainError('internal', 'agent setting write returned no row');
  return { before, after };
}

/** One row's place: an agent (or every agent), an action type (or every one), a company or the group. */
type ConfigKey = Parameters<typeof upsertAgentConfig>[1];

/**
 * What every change of an agent's settings by a person is held to (`agents.config.set` and
 * `agents.settings.save`): the level is one this request may set, the agent takes each action type
 * named, a kind that runs no command stays in Shadow (A1), and Automatic is never set here: only the
 * Executive's sign-off on the promotion report sets it (`agents.promotion.signoff`, AU1). An
 * autonomy left out is not being changed.
 */
async function assertAgentSettings(
  ctx: CommandContext,
  agent: AgentRoleKey,
  entityId: number | null,
  wanted: readonly { actionType: string | null; autonomy?: AgentAutonomy | null | undefined }[],
): Promise<void> {
  await assertScope(ctx, entityId);
  for (const { actionType, autonomy } of wanted) {
    if (actionType !== null) {
      const type = actionTypeOf(actionType);
      if (!type.agents.includes(agent)) {
        throw new DomainError('validation_failed', `${agent} does not take this action`, {
          reason: 'agent_action_unknown',
        });
      }
      if (type.command === undefined && autonomy != null && autonomy !== 'shadow') {
        throw new DomainError('validation_failed', `${type.name} stays in Shadow`, {
          reason: 'agent_action_shadow_only',
        });
      }
    }
    if (autonomy === 'automatic') {
      throw new DomainError('conflict', 'Automatic is set by the sign-off', {
        reason: 'autonomy_automatic_by_signoff',
      });
    }
  }
}

/**
 * Who last changed the autonomy or the cap of these rows, from the audit trail: a row's own
 * `updated_by` may be whoever stopped the agent, which is no change of what the page showed here.
 */
async function settingsChangedBy(ctx: CommandContext, ids: readonly string[]): Promise<ChangedBy> {
  const [id] = await lastChangers(ctx, 'agent_config', [
    { ids, fields: ['autonomy', 'dailySpendCap'] },
  ]);
  return { id };
}

/** Writes one row's autonomy or cap, checked before, with its audit row. */
async function writeAgentSetting(
  ctx: CommandContext,
  key: ConfigKey,
  changes: Partial<Pick<ConfigRow, 'autonomy' | 'dailySpendCapPaise'>>,
): Promise<AgentConfigDto> {
  const { before, after } = await upsertAgentConfig(ctx, key, changes);
  const recorded = (row: ConfigRow) => ({
    autonomy: row.autonomy,
    dailySpendCap: capInRupees(row.dailySpendCapPaise),
  });
  ctx.audit({
    aggregateType: 'agent_config',
    aggregateId: after.id,
    entityId: after.entityId,
    before: before === undefined ? null : recorded(before),
    after: recorded(after),
  });
  return toDto(after);
}

/**
 * `agents.config.set` (`agents.autonomy.write`): an agent's autonomy, for every action type or
 * one, and its daily spend cap in paise, for one company or the group, patch-style: a field left
 * out keeps its value, and a setting that is no longer as it was read (`seen`) is not written over.
 * Automatic is never set here (`assertAgentSettings()`); any other autonomy set on an Automatic
 * action type takes it back by hand.
 */
export const setAgentConfig = defineCommand({
  name: 'agents.config.set',
  permission: 'agents.autonomy.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetAgentConfigInput,
  output: AgentConfigDto,
  constraintReasons: { agent_configs_cap_per_agent_check: 'spend_cap_per_agent' },
  auditFields: ['autonomy', 'dailySpendCap'],
  // What it was stands in the row's own before.
  auditInput: (input) => ({ ...input, seen: undefined }),
  async handler(ctx, input) {
    await assertAgentSettings(ctx, input.agent, input.entityId, [input]);
    const key = { agent: input.agent, actionType: input.actionType, entityId: input.entityId };
    await lockAgentSettingsForChange(ctx.tx, input.agent);
    const row = await lockRow(ctx, key);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: row ?? { autonomy: null, dailySpendCapPaise: null },
      dto: AgentConfigAsRead,
      by: row === undefined ? {} : await settingsChangedBy(ctx, [row.id]),
    });
    return writeAgentSetting(ctx, key, {
      ...(input.autonomy === undefined ? {} : { autonomy: input.autonomy }),
      ...(input.dailySpendCapPaise === undefined
        ? {}
        : { dailySpendCapPaise: input.dailySpendCapPaise }),
    });
  },
});

/**
 * `agents.settings.save` (`agents.autonomy.write`): one agent's page saved with one press, its
 * daily spend cap and the autonomy of its action types at one level, all of it or nothing, under
 * the checks of `agents.config.set` (`assertAgentSettings()`). It takes the agent's settings lock
 * first and holds the whole page as it was read (`seen`) to what is stored now, so a change by
 * someone else, or the nightly check taking an action type back from Automatic, refuses the save
 * rather than being written over. A setting left as it was is not named and never written, so an
 * Automatic action type stays as the sign-off left it. One audit row for each setting changed.
 */
export const saveAgentSettings = defineCommand({
  name: 'agents.settings.save',
  permission: 'agents.autonomy.write',
  minScope: 'all',
  peopleOnly: true,
  input: SaveAgentSettingsInput,
  output: SavedAgentSettingsDto,
  auditFields: ['autonomy', 'dailySpendCap'],
  // What it was stands in each row's own before.
  auditInput: (input) => ({ ...input, seen: undefined }),
  async handler(ctx, input) {
    const { agent, entityId, autonomies, dailySpendCapPaise: cap } = input;
    await assertAgentSettings(ctx, agent, entityId, autonomies);
    await lockAgentSettingsForChange(ctx.tx, agent);
    const c = schema.agentConfigs;
    const rows = await ctx.tx
      .select({
        id: c.id,
        actionType: c.actionType,
        autonomy: c.autonomy,
        dailySpendCapPaise: c.dailySpendCapPaise,
      })
      .from(c)
      .where(and(eq(c.agent, agent), isNullOr(c.entityId, entityId)));
    const stored = (actionType: string | null) => rows.find((r) => r.actionType === actionType);
    // The kinds the page offers a choice for: one that runs no command stays in Shadow.
    const kinds = Object.values(AGENT_ACTION_TYPES)
      .filter((t) => t.agents.includes(agent) && t.command !== undefined)
      .map((t) => t.name);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: {
        dailySpendCapPaise: stored(null)?.dailySpendCapPaise ?? null,
        autonomies: [null, ...kinds].map((actionType) => ({
          actionType,
          autonomy: stored(actionType)?.autonomy ?? null,
        })),
      },
      dto: AgentSettingsAsRead,
      by: await settingsChangedBy(
        ctx,
        rows.map((r) => r.id),
      ),
    });
    const settings: AgentConfigDto[] = [];
    if (cap !== undefined) {
      const key = { agent, actionType: null, entityId };
      settings.push(await writeAgentSetting(ctx, key, { dailySpendCapPaise: cap }));
    }
    for (const { actionType, autonomy } of autonomies) {
      settings.push(await writeAgentSetting(ctx, { agent, actionType, entityId }, { autonomy }));
    }
    return { settings };
  },
});

/**
 * `agents.killswitch.set` (`agents.killswitch`): stops every agent or one, in every company or one,
 * from its next action on, or lets it run again. A switch off at any level stops the agent there
 * (PRD AI-04); suggestions already in an inbox wait and cannot be approved while it is off.
 */
export const setKillSwitch = defineCommand({
  name: 'agents.killswitch.set',
  permission: 'agents.killswitch',
  minScope: 'all',
  peopleOnly: true,
  input: SetKillSwitchInput,
  output: AgentConfigDto,
  auditFields: ['enabled'],
  async handler(ctx, input) {
    await assertScope(ctx, input.entityId);
    const key = { agent: input.agent, actionType: null, entityId: input.entityId };
    const { before, after } = await upsertAgentConfig(ctx, key, { enabled: input.enabled });
    ctx.audit({
      aggregateType: 'agent_config',
      aggregateId: after.id,
      entityId: after.entityId,
      before: before === undefined ? null : { enabled: before.enabled },
      after: { enabled: after.enabled },
    });
    return toDto(after);
  },
});
