// Staff (docs/runs/phase7/vs-people.md point 18): the addresses of the staff list, of one person
// and of their form, and what the list's address says. Pure, so the pages, the screens and their
// tests share them.

import type { StaffMissing, StaffView } from '@shakti/contracts';
import type { Route } from 'next';
import { withQuery } from './grown-list';

export const STAFF_HREF: Route = '/hr/people';
export const NEW_PERSON_HREF: Route = '/hr/people/new';
/** The form for somebody new, in the company as the address names it, with their sign-in chosen. */
export const newPersonHref = (company: string | undefined, signIn?: string): Route =>
  withQuery(NEW_PERSON_HREF, { company, 'sign-in': signIn });
/** People › Phones (fu-phone-empty), and one person's there. */
export const PHONES_HREF: Route = '/hr/phones';
export const personPhonesHref = (userId: string): Route => `${PHONES_HREF}/${userId}` as Route;
export const personHref = (id: string): Route => `${STAFF_HREF}/${id}` as Route;

/** What the person's form can be opened on: the box the reader came to fill in. */
export const PERSON_FORM_PLACES = ['shift', 'manager', 'sign-in'] as const;
export type PersonFormPlace = (typeof PERSON_FORM_PLACES)[number];

export const editPersonHref = (id: string, place?: PersonFormPlace): Route =>
  withQuery(`${STAFF_HREF}/${id}/edit`, { for: place });
/** The same form with a sign-in chosen for the person, to be looked at and saved. */
export const linkSignInHref = (id: string, signIn: string): Route =>
  withQuery(`${STAFF_HREF}/${id}/edit`, { for: 'sign-in', 'sign-in': signIn });

export const personFormPlace = (
  value: string | string[] | undefined,
): PersonFormPlace | undefined => PERSON_FORM_PLACES.find((place) => place === value);

/** A view of the staff list. */
export const staffHref = (place: {
  view: StaffView;
  lacks?: StaffMissing | undefined;
  company?: string | undefined;
  q?: string | undefined;
  show?: string | undefined;
}): Route => withQuery(STAFF_HREF, { ...place });

export const STAFF_LACKS: readonly StaffMissing[] = ['shift', 'manager', 'leave'];

/** The views of a reader: what is missing shows to whoever can settle it (HR, the Executive). */
export const staffViews = (settles: boolean): readonly StaffView[] =>
  settles ? ['missing', 'here', 'left'] : ['here', 'left'];

/** What the address asks of the staff list, within what its reader has. */
export interface StaffPlace {
  view: StaffView;
  /**
   * The address names no view: whoever settles the staff list starts at what is missing, and at
   * who works here when nothing is, or when they look for a name.
   */
  unnamed: boolean;
  lacks: StaffMissing | undefined;
}

export function staffPlace(
  query: { view?: string | string[] | undefined; lacks?: string | string[] | undefined },
  settles: boolean,
  searches: boolean,
): StaffPlace {
  const lack = settles ? STAFF_LACKS.find((one) => one === query.lacks) : undefined;
  const named =
    staffViews(settles).find((view) => view === query.view) ??
    (lack === undefined ? undefined : 'missing');
  const view = named ?? (settles && !searches ? 'missing' : 'here');
  return {
    view,
    unnamed: named === undefined,
    lacks: view === 'missing' ? lack : undefined,
  };
}
