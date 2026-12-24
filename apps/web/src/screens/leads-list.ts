import type { CountLeadViewsInput, LeadRowDto, LeadView, Segment } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { SEGMENTS } from './contract-values';
import { oneOf } from './words';

// The leads list (`/leads`, docs/runs/phase7/vs-customers.md, point 9): what its address holds, and
// how a wait reads. Browser code, so only types come from the contracts.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VIEWS = [
  'attention',
  'to_call',
  'unowned',
  'open',
  'later',
  'closed',
] as const satisfies readonly LeadView[];

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** What an address asks the list for; what it cannot read is as if it were not there. */
export interface LeadsAddress {
  view: LeadView | undefined;
  filters: CountLeadViewsInput;
}

const one = (value: string | string[] | undefined): string | undefined => {
  const text = (Array.isArray(value) ? value[0] : value)?.trim();
  return text === undefined || text === '' ? undefined : text;
};
const id = (value: string | undefined) =>
  value !== undefined && UUID.test(value) ? value.toLowerCase() : undefined;

/**
 * The list's address: `view`, the search `q`, the filters of the row (`with`, `stage`, `work`) and
 * those a report's row sets and no control shows (`source`, `campaign`).
 */
export function leadsAddress(query: Query): LeadsAddress {
  const view = one(query.view);
  const q = one(query.q);
  const ownerId = id(one(query.with));
  const stageKey = one(query.stage);
  const work = one(query.work);
  const sourceId = id(one(query.source));
  const campaign = one(query.campaign);
  const segment: Segment | undefined =
    work !== undefined && oneOf(SEGMENTS, work) ? work : undefined;
  return {
    view: view !== undefined && oneOf(VIEWS, view) ? view : undefined,
    filters: {
      ...(q === undefined || q.length < 2 || q.length > 100 ? {} : { q }),
      ...(ownerId === undefined ? {} : { ownerId }),
      ...(stageKey === undefined || stageKey.length > 64 ? {} : { stageKey }),
      ...(segment === undefined ? {} : { segment }),
      ...(sourceId === undefined ? {} : { sourceId }),
      ...(campaign === undefined || campaign.length > 200 ? {} : { campaign }),
    },
  };
}

/** The names the list's address uses, in the order it is written. */
export const LEADS_PARAMS = ['view', 'q', 'with', 'stage', 'work', 'source', 'campaign'] as const;

/** The list at another of its views, or with some of its address changed; the rest is kept. */
export function leadsHref(query: Query, change: Readonly<Record<string, string>>): Route {
  const params = new URLSearchParams();
  for (const name of LEADS_PARAMS) {
    const value = change[name] ?? one(query[name]) ?? '';
    if (value !== '') params.set(name, value);
  }
  const rest = params.toString();
  return (rest === '' ? '/leads' : `/leads?${rest}`) as Route;
}

/**
 * How a wait is coloured. What is late is the reader's own to mend in their list of calls, and
 * theirs to watch in a team's, where a lead nobody has comes before it.
 */
export function waitTone(wait: LeadRowDto['waitsFor'], own: boolean): StatusTone {
  switch (wait?.kind) {
    case 'owner':
    case 'order_held':
      return 'danger';
    case 'callback_due':
      return own ? 'danger' : 'warning';
    case 'first_call':
      return wait.late ? (own ? 'danger' : 'warning') : 'neutral';
    case 'sizing_missing':
    case 'quote_expiring':
      return 'warning';
    case 'call_set':
    case 'quote_ready':
      return 'info';
    case 'follow_up':
    case 'quote_answer':
    case undefined:
      return 'neutral';
  }
}
