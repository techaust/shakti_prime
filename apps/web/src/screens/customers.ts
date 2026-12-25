// Customer screens: pure helpers the pages, the leads grid and the board share.

import type { Account360Dto, TagDto } from '@shakti/contracts';
import type { Route } from 'next';

/** The views of a customer's page, in the order they stand; the address names the open one. */
export const CUSTOMER_PAGE_VIEWS = ['open', 'orders', 'papers', 'people', 'history'] as const;
export type CustomerPageView = (typeof CUSTOMER_PAGE_VIEWS)[number];

/** A customer's page as one company deals with them, at one of its views when it is given. */
export function customerHref(accountId: string, entityId: number, view?: CustomerPageView): Route {
  const at = view === undefined || view === 'open' ? '' : `&view=${view}`;
  return `/customers/${accountId}?company=${String(entityId)}${at}` as Route;
}

/** The view of a customer's page an address asks for; Open now without one it knows. */
export function customerPageView(value: string | string[] | undefined): CustomerPageView {
  return CUSTOMER_PAGE_VIEWS.find((view) => view === value) ?? 'open';
}

/** A place on the map: by its point where it was taken, else by its village and PIN. */
export function mapHref(site: {
  lat: number | null;
  lng: number | null;
  village: string | null;
  district: string | null;
  pin: string | null;
}): string | undefined {
  const query =
    site.lat !== null && site.lng !== null
      ? `${String(site.lat)},${String(site.lng)}`
      : [site.village, site.district, site.pin].filter((part) => part !== null).join(', ');
  return query === ''
    ? undefined
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** The company an Account 360 address asks for, when it names a whole number. */
export function companyParam(value: string | string[] | undefined): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || !/^[1-9][0-9]{0,4}$/.test(raw)) return undefined;
  return Number(raw);
}

/** A due time typed into a `datetime-local` field, read as India time, as an ISO instant. */
export function dueFromLocal(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const at = Date.parse(`${value}:00+05:30`);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}

/** An instant as a `datetime-local` value in India time, for a field's starting value. */
export function localFromIso(iso: string): string {
  const shifted = new Date(Date.parse(iso) + (5 * 60 + 30) * 60_000);
  return shifted.toISOString().slice(0, 16);
}

/** Whether `value` is one of `list`, narrowing it for a typed catalogue key. */
export function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

/** The tags the viewer may take off the list: one of the whole group only while all are viewed. */
export function archivableTags(
  view: Pick<Account360Dto, 'tags' | 'canManageTags' | 'canArchiveGroupTags'>,
): TagDto[] {
  if (!view.canManageTags) return [];
  return view.tags.filter((tag) => tag.entityId !== null || view.canArchiveGroupTags);
}
