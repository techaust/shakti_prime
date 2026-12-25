'use server';

// The company in view, for the tabs of one browser (docs/07-security.md §3.1): what is in view now,
// and going on in the company a tab was in. The choice itself is `switchEntity` (`auth.ts`).

import { CompanyInViewDto, DomainError } from '@shakti/contracts';
import { assertDrawnFor } from '@shakti/domain';
import { currentSession } from '../auth/current-principal';
import { putInView } from '../auth/company-in-view';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, signedInQuietly } from './support';

/** Which company is in view, asked by a tab in the background: the session is not extended. */
export async function companyInView(): Promise<ActionResult<CompanyInViewDto>> {
  return toResult('companyInView', async () => {
    const { entityIds } = await signedInQuietly();
    return { company: entityIds.length === 1 ? (entityIds[0] ?? null) : null };
  });
}

/**
 * Brings back the company this tab still shows, after another tab changed it, without leaving the
 * page: what is in hand on it stays. Refused for a company the person holds no role in any more.
 */
export async function stayInCompany(
  rawInput: unknown,
  sentWith?: unknown,
): Promise<ActionResult<CompanyInViewDto>> {
  return toResult('stayInCompany', async () => {
    const principal = await signedIn();
    assertDrawnFor(principal, commandOptions(await requestMeta(), sentWith).drawnFor);
    const input = parseInput(CompanyInViewDto, rawInput);
    const session = await currentSession();
    const put = session && (await putInView(session.access, input.company ?? undefined));
    if (put !== true) {
      throw new DomainError('forbidden', 'the person holds no role in the company');
    }
    return input;
  });
}
