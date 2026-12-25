'use server';

import { SignedInNowDto } from '@shakti/contracts';
import { currentSessionQuietly } from '../auth/current-principal';
import { defaultAuthDeps } from '../auth/deps';
import { toResult, type ActionResult } from './result';
import { signedInQuietly } from './support';

/**
 * Who is signed in on this browser now, asked by a page that was drawn for somebody else
 * (`components/shell/use-other-person.ts`): the name alone, and in `person` whether it is the page's
 * own person again. The page asks by itself, so the session is checked and never extended (WEB-8).
 */
export async function signedInNow(): Promise<ActionResult<SignedInNowDto>> {
  return toResult('signedInNow', async () => {
    await signedInQuietly();
    const session = await currentSessionQuietly();
    return SignedInNowDto.parse({
      name: session?.access.name ?? '',
      at: defaultAuthDeps().now().getTime(),
    });
  });
}
