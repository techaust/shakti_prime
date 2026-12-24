import { OpenedForSchema, type Principal } from '@shakti/contracts';
import { OPENED_FOR_HEADER } from './opened-for';

/**
 * The person as they act in the companies the page of this call was drawn for
 * (`OPENED_FOR_HEADER`): a question or a talk is about the companies in view, which another tab may
 * have changed since. `undefined` when one of them is no longer in view, was never the person's, or
 * the call does not say, and the route then answers `company_changed`. It only ever narrows.
 */
export function asOpenedFor(headers: Headers, principal: Principal): Principal | undefined {
  const companies = OpenedForSchema.safeParse(
    headers.get(OPENED_FOR_HEADER)?.split(',').map(Number),
  );
  if (!companies.success) return undefined;
  if (companies.data.some((id) => !principal.entityIds.includes(id))) return undefined;
  return { ...principal, entityIds: [...new Set(companies.data)] };
}
