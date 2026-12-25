import { notFound } from 'next/navigation';
import { companyNames, type ScreenAccess } from './access';
import { companyParam } from './customers';

export interface SettingCompany {
  /** The company the page shows. */
  entityId: number;
  name: string;
  /** Every company in view, in the order of the page's tabs. */
  companies: { id: number; name: string }[];
}

/** The companies in view, with their names. */
export function companiesInView({
  access,
  principal,
}: Pick<ScreenAccess, 'access' | 'principal'>): { id: number; name: string }[] {
  const names = companyNames(access);
  return principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
}

/**
 * The company a setting of one company shows: the one in the address, else the first in view, which
 * is the one chosen at the top when there is one. A company outside the view is not found, as one
 * that does not exist is.
 */
export function settingCompany(
  screen: Pick<ScreenAccess, 'access' | 'principal'>,
  asked: string | string[] | undefined,
): SettingCompany {
  const companies = companiesInView(screen);
  const id = companyParam(asked);
  const shown = asked === undefined ? companies[0] : companies.find((c) => c.id === id);
  if (shown === undefined) notFound();
  return { entityId: shown.id, name: shown.name, companies };
}
