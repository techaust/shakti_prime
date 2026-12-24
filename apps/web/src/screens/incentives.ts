// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3): what the screens read from their
// address. Pure, so the pages and their tests share them.

import type { IncentivePayeeKind } from '@shakti/contracts';
import type { Route } from 'next';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `?month=2026-10`, a calendar month. */
export function monthParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : undefined;
}

/** `?payee=person:<id>` or `partner:<id>`, the statement asked for. */
export function payeeParam(
  value: string | string[] | undefined,
): { kind: IncentivePayeeKind; id: string } | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const match = raw === undefined ? null : /^(person|partner):(.+)$/.exec(raw);
  const id = match?.[2];
  if (match === null || id === undefined || !UUID.test(id)) return undefined;
  return { kind: match[1] === 'partner' ? 'partner' : 'person', id };
}

/** `?cursor=`, the page after another, as the list gave it. */
export function cursorParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && /^[A-Za-z0-9_-]{1,200}$/.test(raw) ? raw : undefined;
}

/** The screen's address for a company, a month and, when given, a payee or a page. */
export function incentivesHref(
  entityId: number,
  month: string,
  extra: { payee?: { kind: IncentivePayeeKind; id: string }; cursor?: string } = {},
): Route {
  const payee = extra.payee === undefined ? '' : `&payee=${extra.payee.kind}:${extra.payee.id}`;
  const cursor = extra.cursor === undefined ? '' : `&cursor=${extra.cursor}`;
  return `/hr/incentives?company=${String(entityId)}&month=${month}${payee}${cursor}` as Route;
}

/** A number of units as people read it: `3`, `2.5`, `12.275`. */
export const unitsText = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/, '') : value;
