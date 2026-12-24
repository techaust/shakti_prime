// The assistants' pages (docs/runs/phase7/vs-settings-systems.md points 4 to 7): their addresses,
// and what a row says an assistant may do. Pure functions, so the pages and their tests share them;
// browser code, so no contracts values.

import type { AgentAutonomy, AgentRoleKey, AgentSettingDto } from '@shakti/contracts';
import type { Route } from 'next';
import { AGENT_AUTONOMY_LEVELS, AGENT_ROLES } from './contract-values';

/**
 * Each assistant's part of its page's address, in the words of its name. It stays as it is when a
 * name changes, since notices and people's own links keep it.
 */
export const ASSISTANT_SLUGS = {
  'agent:triage': 'lead-sorting',
  'agent:concierge': 'whatsapp-replies',
  'agent:copilot': 'call-notes',
  'agent:sizing': 'draft-quotes',
  'agent:orchestrator': 'project-follow-up',
  'agent:chief': 'morning-briefing',
} as const satisfies Record<AgentRoleKey, string>;

/** The assistant an address names, or undefined. */
export function assistantOf(slug: string): AgentRoleKey | undefined {
  return AGENT_ROLES.find((agent) => ASSISTANT_SLUGS[agent] === slug);
}

/** The three tabs of an assistant's page, as the address names them; the first needs no name. */
export const ASSISTANT_VIEWS = ['settings', 'record', 'runs'] as const;
export type AssistantView = (typeof ASSISTANT_VIEWS)[number];

export function assistantView(value: string | string[] | undefined): AssistantView {
  return ASSISTANT_VIEWS.find((view) => view === value) ?? 'settings';
}

/** One assistant's page, on a tab, for a company (left out, the companies being viewed). */
export function assistantHref(
  agent: AgentRoleKey,
  {
    view = 'settings',
    company,
    ...others
  }: {
    view?: AssistantView;
    company?: number | undefined;
    from?: string | undefined;
    to?: string | undefined;
    outcome?: string | undefined;
    cursor?: string | undefined;
  } = {},
): Route {
  const query = new URLSearchParams();
  if (company !== undefined) query.set('company', String(company));
  if (view !== 'settings') query.set('view', view);
  for (const [name, value] of Object.entries(others)) {
    if (value !== undefined) query.set(name, value);
  }
  const asked = query.toString();
  return `/admin/agents/${ASSISTANT_SLUGS[agent]}${asked === '' ? '' : `?${asked}`}` as Route;
}

/** What a kind of work may do here: one that runs nothing only practises, whatever is set. */
export function levelOf(type: AgentSettingDto['actionTypes'][number]): AgentAutonomy {
  return type.shadowOnly ? 'shadow' : type.effective.autonomy;
}

/** How a row of the assistants' table says what one may do. */
export type AssistantStanding =
  | { state: 'stopped' }
  /** With no daily limit, here or for the group, it makes no call at all. */
  | { state: 'no_limit' }
  /** The furthest any of its kinds of work may go, and how many of them stay below that. */
  | { state: 'works'; level: AgentAutonomy; below: number };

export function standingOf(setting: AgentSettingDto): AssistantStanding {
  if (setting.stopped) return { state: 'stopped' };
  if (setting.dailySpendCapPaise === null && setting.groupCapPaise === null) {
    return { state: 'no_limit' };
  }
  const levels = setting.actionTypes.map(levelOf);
  const far = (level: AgentAutonomy) => AGENT_AUTONOMY_LEVELS.indexOf(level);
  const level = levels.reduce<AgentAutonomy>(
    (most, next) => (far(next) > far(most) ? next : most),
    levels.length === 0 ? setting.effective.autonomy : 'shadow',
  );
  return { state: 'works', level, below: levels.filter((l) => far(l) < far(level)).length };
}

/** What people decided on an assistant's suggestions in the rule's window, all kinds together. */
export function decisionsOf(setting: AgentSettingDto): { decided: number; unedited: number } {
  return setting.actionTypes.reduce(
    (sum, type) => ({ decided: sum.decided + type.decided, unedited: sum.unedited + type.unedited }),
    { decided: 0, unedited: 0 },
  );
}
