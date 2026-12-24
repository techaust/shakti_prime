import { notFound } from 'next/navigation';
import { companyNames, type ScreenAccess } from './access';
import { companyParam } from './customers';

/** A company of the request, as a page's tabs name it. */
export interface SettingCompany {
  id: number;
  name: string;
}

/**
 * The companies a setting of one company has a tab for, those being viewed, and the one its page
 * shows: the address's (`?company=`), else the first. One that is not being viewed is not found,
 * as one that does not exist.
 */
export function settingCompany(
  { principal, access }: Pick<ScreenAccess, 'principal' | 'access'>,
  asked: string | string[] | undefined,
): { company: SettingCompany; companies: SettingCompany[] } {
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
  const id = companyParam(asked) ?? companies[0]?.id;
  const company = companies.find((c) => c.id === id);
  if (company === undefined) notFound();
  return { company, companies };
}
