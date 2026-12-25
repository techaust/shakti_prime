import { OpenedForSchema, type Principal } from '@shakti/contracts';
import { OPENED_FOR_HEADER } from './opened-for-said';

/** Why a call's page may not act: another person signed in since, or another company is in view. */
export type NotOpenedFor = 'person_changed' | 'company_changed';

const said = (headers: Headers): [person: string | undefined, companies: string | undefined] => {
  const [person, companies] = headers.get(OPENED_FOR_HEADER)?.split(';') ?? [];
  return [person, companies];
};

/**
 * Whether the page of this call was drawn for the person now signed in, as `assertDrawnFor()` asks
 * of a command. A call that does not say is not: the route answers `person_changed` before it
 * counts, reads or writes anything of theirs.
 */
export const isDrawnFor = (headers: Headers, principal: Principal): boolean =>
  said(headers)[0] === principal.id;

/**
 * The person as they act in the companies the page of this call was drawn for
 * (`OPENED_FOR_HEADER`): a question or a talk is about the companies in view, which another tab may
 * have changed since. The reason instead when the page is another person's, when one of the
 * companies is no longer in view or was never the person's, or when the call does not say. It only
 * ever narrows.
 */
export function asOpenedFor(headers: Headers, principal: Principal): Principal | NotOpenedFor {
  if (!isDrawnFor(headers, principal)) return 'person_changed';
  const companies = OpenedForSchema.safeParse(said(headers)[1]?.split(',').map(Number));
  if (!companies.success) return 'company_changed';
  if (companies.data.some((id) => !principal.entityIds.includes(id))) return 'company_changed';
  return { ...principal, entityIds: [...new Set(companies.data)] };
}
