// Where a report's old address leads now that the reports have one library
// (docs/runs/phase7/vs-insight.md point 1): the second library, its five stock reports, and ad ROI,
// which is a tab of the leads report. Pure, so a page that only sends a person on, and any saved
// link, use one list.

import type { Route } from 'next';
import { REPORT_SLUGS } from './inventory-reports';

/** Each address that moved, with the choice its new page opens on, if any. */
const MOVED: ReadonlyMap<string, { to: string; choose?: readonly [name: string, value: string] }> =
  new Map([
    ['/inventory/reports', { to: '/reports' }],
    ...Object.values(REPORT_SLUGS).map(
      (slug) => [`/inventory/reports/${slug}`, { to: `/reports/${slug}` }] as const,
    ),
    ['/reports/ad_roi', { to: '/reports/funnel', choose: ['group', 'campaign'] }],
  ]);

/**
 * The new address of a report's old one, with the choices of the link kept (`query` as a page
 * receives it); undefined for an address that did not move.
 */
export function movedReportAddress(
  pathname: string,
  query: Readonly<Record<string, string | string[] | undefined>> = {},
): Route | undefined {
  const moved = MOVED.get(pathname);
  if (moved === undefined) return undefined;
  const kept = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name === moved.choose?.[0]) continue;
    for (const one of value === undefined ? [] : [value].flat()) kept.append(name, one);
  }
  if (moved.choose !== undefined) kept.append(...moved.choose);
  const search = kept.toString();
  return `${moved.to}${search === '' ? '' : `?${search}`}` as Route;
}
