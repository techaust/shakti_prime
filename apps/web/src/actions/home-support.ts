import {
  DomainError,
  hasGrant,
  type PermissionKey,
  type Principal,
  type Scope,
} from '@shakti/contracts';
import type { HomeSection } from '../screens/home';
import { requestMeta, sessionSectionEntities, signedInIn, testNow } from './support';

// What the home page's reads share (`home.ts`, `home-day.ts`): not actions, so not callable from a
// browser.

const listed = (section: HomeSection | readonly HomeSection[]): readonly HomeSection[] =>
  typeof section === 'string' ? [section] : section;

/**
 * Runs a section's read once in each company the session gives that section, as the person acts
 * in that company (their grants and team there, not the intersection of "All companies"), and puts
 * the answers together: every read answers one entry per company. The companies come from the
 * session, never from the caller's arguments, so no call opens more transactions than the person
 * holds companies. Each section's `run` names its own query for the slow-query log.
 */
export async function inEach<T>(
  section: HomeSection | readonly HomeSection[],
  run: (principal: Principal, scope: { entityIds: number[]; requestId: string }) => Promise<T[]>,
  holds: (principal: Principal) => boolean = () => true,
): Promise<T[]> {
  const entityIds = await sessionSectionEntities(...listed(section));
  const { requestId } = await requestMeta();
  const parts = await Promise.all(
    entityIds.map(async (entityId) => {
      const principal = await signedInIn(entityId);
      return holds(principal) ? run(principal, { entityIds: [entityId], requestId }) : [];
    }),
  );
  return parts.flat();
}

/**
 * Whether the person holds what a block of RP1a's needs in a company: a block they cannot read
 * anywhere is left out of the page, as the General Manager's figures are, rather than shown as a
 * refusal (an Admin may have taken a grant off an Executive's role).
 */
export const can =
  (...grants: readonly [PermissionKey, Scope][]) =>
  (principal: Principal) =>
    grants.some(([key, scope]) => hasGrant(principal.permissions, key, scope));

/** The companies of a section where the person holds a block's grant; none leaves it out. */
export async function anyHolds(
  section: HomeSection | readonly HomeSection[],
  holds: (p: Principal) => boolean,
) {
  const entityIds = await sessionSectionEntities(...listed(section));
  const principals = await Promise.all(entityIds.map((id) => signedInIn(id)));
  return principals.some(holds);
}

/**
 * A read's answer, or undefined where the person's rights in that company do not cover it: its
 * line or part is then left out of the page, never said to be empty. A record that is not there for
 * them (`not_found`) is one of those only where the caller names it. Any other failure stays one.
 */
export async function whereAllowed<T>(
  read: () => Promise<T>,
  codes: readonly DomainError['code'][] = ['forbidden'],
): Promise<T | undefined> {
  try {
    return await read();
  } catch (e) {
    if (e instanceof DomainError && codes.includes(e.code)) return undefined;
    throw e;
  }
}

/** One read once in each company of a section, the companies left out where it is not theirs. */
export async function eachWhereAllowed<T>(
  section: HomeSection | readonly HomeSection[],
  run: (...args: [...Parameters<Parameters<typeof inEach<T>>[1]>, now: Date]) => Promise<T>,
): Promise<T[]> {
  const now = (await testNow()) ?? new Date();
  return inEach(section, async (principal, scope) => {
    const answer = await whereAllowed(() => run(principal, scope, now));
    return answer === undefined ? [] : [answer];
  });
}
