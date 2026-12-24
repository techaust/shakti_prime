import type { Segment } from '@shakti/contracts';
import { notFound } from 'next/navigation';
import type { ScreenAccess } from './access';
import { SEGMENTS } from './contract-values';
import { oneParam, settingHref } from './setting-address';
import { companiesInView } from './setting-company';

/** In the address: the list every company shares, which a view of one company does not open at. */
const SHARED = 'shared';

export interface CallResultsPlace {
  /** The company whose list it is, or null for the one every company shares. */
  entityId: number | null;
  companyName: string | undefined;
  segment: Segment | null;
  companies: { id: number; name: string }[];
  /** The address of the same page for another company or business line. */
  href: (path: string, to?: { entityId?: number | null; segment?: Segment | null }) => string;
}

/**
 * Whose call results and scores the address asks for. Without a company in it the page opens at the
 * one chosen at the top, else at what every company shares; a company out of view is not found.
 */
export function callResultsPlace(
  screen: Pick<ScreenAccess, 'access' | 'principal' | 'activeEntityId'>,
  search: Record<string, string | string[] | undefined>,
): CallResultsPlace {
  const companies = companiesInView(screen);
  const asked = oneParam(search.company);
  const wanted = asked ?? (screen.activeEntityId === undefined ? SHARED : screen.activeEntityId);
  const company = companies.find((c) => String(c.id) === String(wanted));
  if (company === undefined && wanted !== SHARED) notFound();
  const entityId = company?.id ?? null;
  const segment = SEGMENTS.find((s) => s === oneParam(search.line)) ?? null;
  return {
    entityId,
    companyName: company?.name,
    segment,
    companies,
    href: (path, to = {}) => {
      const next = { entityId, segment, ...to };
      return settingHref(path, {
        company: next.entityId ?? SHARED,
        line: next.segment ?? undefined,
      });
    },
  };
}
