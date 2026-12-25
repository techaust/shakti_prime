// The five views of `/projects` (docs/runs/phase7/vs-projects.md, points 2 to 6): their addresses,
// what an address narrows them by, and how what a project waits for reads as a badge. Pure
// functions, so the pages, the lists and their tests share them. Browser code: types only from the
// contracts.

import type {
  CmcState,
  ProjectBoardRowDto,
  ProjectFlow,
  ProjectLaneDto,
  ProjectSegment,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { PROJECT_FLOWS, PROJECT_SEGMENTS } from './contract-values';
import { companyParam, isOneOf } from './customers';
import { CMC_REGISTER_STATES } from './handover';

/** The views, in the order of their tabs: the key that names each in `projects.views`. */
export const PROJECT_VIEWS = ['attention', 'going', 'steps', 'finished', 'contracts'] as const;
export type ProjectView = (typeof PROJECT_VIEWS)[number];

/** By step and the contracts are the company's, not a list of one's own projects. */
const COMPANY_VIEWS: ReadonlySet<ProjectView> = new Set(['steps', 'contracts']);

export function visibleViews(readsCompany: boolean): readonly ProjectView[] {
  return PROJECT_VIEWS.filter((view) => readsCompany || !COMPANY_VIEWS.has(view));
}

/** The view a `?view=` value names. */
export function projectView(value: string | string[] | undefined): ProjectView | undefined {
  return typeof value === 'string' && isOneOf(PROJECT_VIEWS, value) ? value : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STEP_KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** What stands for no step in a lane's address; no step's key can be it. */
const NO_STEP = '-';

/** The least and the most letters the search takes (`ProjectBoardInput`). */
export const SEARCH_LEAST = 2;
const SEARCH_MOST = 100;

/** Where a project stands, as an address names it: a step of one flow, or a key of either. */
export interface StepFilter {
  flow?: ProjectFlow;
  step?: string;
  noStep?: true;
}

/** `surya_ghar.survey`: a lane's place in an address, for one flow, since both have a survey. */
export function laneParam(lane: Pick<ProjectLaneDto, 'flow' | 'key'>): string {
  return `${lane.flow}.${lane.key ?? NO_STEP}`;
}

/** Reads `laneParam()` back; a key alone, as a report's link gives it, means either flow. */
export function stepFilter(value: string | undefined): StepFilter {
  if (value === undefined) return {};
  const [first = '', second] = value.split('.', 2);
  if (second === undefined) return STEP_KEY.test(first) ? { step: first } : {};
  if (!isOneOf(PROJECT_FLOWS, first)) return {};
  if (second === NO_STEP) return { flow: first, noStep: true };
  return STEP_KEY.test(second) ? { flow: first, step: second } : {};
}

/** What the address narrows the lists by, as their reads take it. */
export interface ProjectFilters {
  entityId?: number;
  q?: string;
  segment?: ProjectSegment;
  personId?: string;
}

export interface ProjectsAddress {
  view: ProjectView | undefined;
  filters: ProjectFilters;
  step: StepFilter;
  /** The contracts of one state; those due or ended when none is named. */
  contracts: CmcState | undefined;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

const text = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** The address of `/projects`; a value it does not know narrows nothing. */
export function projectsAddress(query: Query): ProjectsAddress {
  const entityId = companyParam(query.company);
  const q = text(query.q)?.trim();
  const segment = text(query.segment);
  const person = text(query.person);
  const state = text(query.contracts);
  return {
    view: projectView(query.view),
    filters: {
      ...(entityId === undefined ? {} : { entityId }),
      ...(q !== undefined && q.length >= SEARCH_LEAST && q.length <= SEARCH_MOST ? { q } : {}),
      ...(segment !== undefined && isOneOf(PROJECT_SEGMENTS, segment) ? { segment } : {}),
      ...(person !== undefined && UUID.test(person) ? { personId: person } : {}),
    },
    step: stepFilter(text(query.step)),
    contracts: state !== undefined && isOneOf(CMC_REGISTER_STATES, state) ? state : undefined,
  };
}

/** What each view keeps of the address when a person goes to it from another. */
const KEPT: Record<ProjectView, readonly string[]> = {
  attention: ['company', 'q', 'segment', 'person', 'step'],
  going: ['company', 'q', 'segment', 'person', 'step'],
  steps: ['company', 'q', 'segment', 'person'],
  finished: ['company', 'q', 'segment', 'person'],
  contracts: ['company'],
};

/** A view of the list, with what it is narrowed by. */
export function projectsHref(view: ProjectView, query: Query = {}): Route {
  const params = new URLSearchParams({ view });
  for (const name of KEPT[view]) {
    const value = text(query[name]);
    if (value !== undefined) params.set(name, value);
  }
  return `/projects?${params.toString()}` as Route;
}

/** A lane of By step as its list, on Going on, where every project of the lane stands. */
export function laneHref(lane: Pick<ProjectLaneDto, 'flow' | 'key'>, query: Query = {}): Route {
  return projectsHref('going', { ...query, step: laneParam(lane) });
}

/** How what a project waits for reads: late is wrong, ours needs a person, the rest is known. */
export function waitTone(row: Pick<ProjectBoardRowDto, 'waiting' | 'late'>): StatusTone {
  if (row.waiting.turn === 'held') return 'neutral';
  if (row.late) return 'danger';
  return row.waiting.turn === 'ours' ? 'warning' : 'info';
}
