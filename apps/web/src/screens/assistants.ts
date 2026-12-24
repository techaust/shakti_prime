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

/** The colour of each level: how far it goes without a person's word. */
export const AUTONOMY_TONE = {
  shadow: 'neutral',
  suggest: 'info',
  needs_approval: 'success',
  automatic: 'accent',
} as const satisfies Record<AgentAutonomy, string>;

/** How a row of the assistants' table says what one may do. */
export type AssistantStanding =
  | { state: 'stopped' }
  /** With no daily limit, here or for the group, it makes no call at all. */
  | { state: 'no_limit' }
  /** Viewing every company, which set no limit together: it works in this many that have one. */
  | { state: 'some_companies'; companies: number }
  /** The furthest any of its kinds of work may go, and how many of them stay below that. */
  | { state: 'works'; level: AgentAutonomy; below: number };

export function standingOf(setting: AgentSettingDto): AssistantStanding {
  if (setting.stopped) return { state: 'stopped' };
  if (setting.dailySpendCapPaise === null && setting.groupCapPaise === null) {
    return setting.companiesWithCap > 0
      ? { state: 'some_companies', companies: setting.companiesWithCap }
      : { state: 'no_limit' };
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
    (sum, type) => ({
      decided: sum.decided + type.decided,
      unedited: sum.unedited + type.unedited,
    }),
    { decided: 0, unedited: 0 },
  );
}

/** What the promotion rule says of an assistant's record in one company, for one sentence. */
export type RecordVerdict =
  /** Every kind of its work always waits for a person, so no record changes that. */
  | { verdict: 'never' }
  /** These kinds meet the rule, or do their work on their own already. */
  | { verdict: 'enough'; kinds: string[] }
  /** None does yet; the nearest to it is the one with the most decisions. */
  | { verdict: 'short'; kind: string; decided: number; share: number | null };

/**
 * The verdict over one assistant's record, from the promotion rule's own figures: how often people
 * approved without a change, never how far its practice matched what they did.
 */
export function recordVerdict(setting: AgentSettingDto): RecordVerdict {
  const kinds = setting.actionTypes.filter((k) => k.automaticAvailable && !k.shadowOnly);
  const most = kinds.reduce<AgentSettingDto['actionTypes'][number] | undefined>(
    (best, kind) => (best === undefined || kind.decided > best.decided ? kind : best),
    undefined,
  );
  if (most === undefined) return { verdict: 'never' };
  const enough = kinds.filter((k) => k.meetsRule || levelOf(k) === 'automatic');
  return enough.length > 0
    ? { verdict: 'enough', kinds: enough.map((k) => k.actionType) }
    : {
        verdict: 'short',
        kind: most.actionType,
        decided: most.decided,
        share: most.uneditedShare,
      };
}

const DAY_MS = 86_400_000;

/** The record's first period: the 90 days of the promotion rule, today included. */
export function recordPeriod(today: string, days: number): { from: string; to: string } {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * DAY_MS);
  return { from: from.toISOString().slice(0, 10), to: today };
}
