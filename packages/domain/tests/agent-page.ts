import type { AgentRoleKey, AgentSettingDto, AgentSettingsAsRead } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { AGENT_ACTION_TYPES } from '../src/ai/action-types';

/** One setting of an agent as it stands, for the `seen` of `agents.config.set`. */
export async function configNow(key: {
  agent: string;
  actionType: string | null;
  entityId: number | null;
}): Promise<{ autonomy: string | null; dailySpendCapPaise: number | null }> {
  const [row] = await asMigrator(
    (m) => m<{ autonomy: string | null; cap: string | null }[]>`
      select autonomy, daily_spend_cap_paise::text as cap from agent_configs
       where agent = ${key.agent} and action_type is not distinct from ${key.actionType}
         and entity_id is not distinct from ${key.entityId}`,
  );
  return {
    autonomy: row?.autonomy ?? null,
    dailySpendCapPaise: row?.cap == null ? null : Number(row.cap),
  };
}

/** An agent's page at a level as it stands: its limit, and what each of its boxes holds. */
export async function pageNow(
  agent: AgentRoleKey,
  entityId: number | null,
): Promise<AgentSettingsAsRead> {
  const kinds = Object.values(AGENT_ACTION_TYPES)
    .filter((t) => t.agents.includes(agent) && t.command !== undefined)
    .map((t) => t.name);
  const autonomies = await Promise.all(
    [null, ...kinds].map(async (actionType) => ({
      actionType,
      autonomy: (await configNow({ agent, actionType, entityId })).autonomy,
    })),
  );
  const { dailySpendCapPaise } = await configNow({ agent, actionType: null, entityId });
  return { dailySpendCapPaise, autonomies } as AgentSettingsAsRead;
}

/** The facts the assistant's page sends, from what it read (`shownOn()` of `assistant-form.tsx`). */
export const shownOn = (setting: AgentSettingDto): AgentSettingsAsRead => ({
  dailySpendCapPaise: setting.dailySpendCapPaise,
  autonomies: [
    { actionType: null, autonomy: setting.autonomy },
    ...setting.actionTypes
      .filter((k) => !k.shadowOnly)
      .map(({ actionType, autonomy }) => ({ actionType, autonomy })),
  ],
});
