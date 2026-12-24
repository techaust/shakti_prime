// J1's project screens (docs/03-roadmap-appendix/phase4.md §6.1): links, badges, the project page's
// tabs and the steps editor's keys. Pure functions, so the screens and their tests share them.
// Browser code: types only from the contracts.

import type { ProjectFlow, ProjectState } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { approvalsHref } from './approvals';
import type { ProjectView } from './project-list';

/** Where on a project's page an address opens, and the view of the list its way back returns to. */
export interface ProjectPlace {
  tab?: ProjectTab;
  from?: ProjectView | undefined;
}

function withPlace(path: string, { tab, from }: ProjectPlace): Route {
  const params = new URLSearchParams();
  if (tab !== undefined) params.set('tab', tab);
  if (from !== undefined) params.set('from', from);
  const query = params.toString();
  return (query === '' ? path : `${path}?${query}`) as Route;
}

/** The project page of one project. */
export function projectHref(entityId: number, projectId: string, place: ProjectPlace = {}): Route {
  return withPlace(`/projects/${String(entityId)}/${projectId}`, place);
}

/** A project's own pages: each is one form, which loads with its page. */
export type ProjectForm = 'answer' | 'send' | 'details' | 'people';

export function projectFormHref(
  entityId: number,
  projectId: string,
  form: ProjectForm,
  from?: ProjectView,
): Route {
  return withPlace(`/projects/${String(entityId)}/${projectId}/${form}`, { from });
}

/** The papers of one company that wait to be checked, on Papers and approvals. */
export function documentQueueHref(entityId: number): Route {
  return approvalsHref('todo', { entityId, group: 'paper' });
}

/** How each state of a project reads as a badge. */
export const PROJECT_STATE_TONE: Record<ProjectState, StatusTone> = {
  active: 'accent',
  on_hold: 'warning',
  completed: 'success',
  cancelled: 'neutral',
};

/** The project page's tabs, in order: the key that names the tab in `projects.tabs`. */
export const PROJECT_TABS = ['steps', 'survey', 'papers', 'checks', 'costs', 'handover'] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

/** The tabs of addresses kept from before: in notices, messages and people's bookmarks. */
const EARLIER_TABS: Readonly<Record<string, ProjectTab>> = {
  milestones: 'steps',
  subsidy: 'steps',
  documents: 'papers',
  qc: 'checks',
};

/** The tab a `?tab=` value names; nothing for a value that names none. */
export function projectTab(value: string | string[] | undefined): ProjectTab | undefined {
  if (typeof value !== 'string') return undefined;
  if ((PROJECT_TABS as readonly string[]).includes(value)) return value as ProjectTab;
  return EARLIER_TABS[value];
}

/**
 * The tabs a caller sees of a project: Costs only for a holder of `finance.cost.read` for the
 * company (PRD PRJ-05), whose address answers not found to anyone else; and Checks on a project
 * with steps alone, since a rooftop's quality check is a stage of its own.
 */
export function visibleProjectTabs(flow: ProjectFlow, readsCosts: boolean): readonly ProjectTab[] {
  return PROJECT_TABS.filter(
    (tab) => (tab !== 'costs' || readsCosts) && (tab !== 'checks' || flow === 'standard'),
  );
}

/**
 * A new step's key from its name, as the steps editor makes it: lower case letters, digits and
 * `_`, starting with a letter, at most 40 characters, and none the list already has (`_2`, `_3`…).
 */
export function stepKeyFrom(title: string, taken: ReadonlySet<string>): string {
  const base =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^[^a-z]+/, '')
      .replace(/_+$/, '')
      .slice(0, 36) || 'step';
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${String(n)}`;
  return key;
}

/** A map in a new tab, told the site's point and nothing else. */
export function mapHref(point: { lat: number; lng: number }): string {
  const query = `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
