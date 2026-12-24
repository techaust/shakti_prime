import type { UserAccess } from '@shakti/domain';
import { cookies } from 'next/headers';
import { ACTIVE_ENTITY_COOKIE } from './current-principal';

/**
 * Puts one company in view, or all of them, for every tab of this browser: the entity switcher's
 * cookie. False, and nothing changed, for a company the person holds no role in.
 */
export async function putInView(
  access: Pick<UserAccess, 'entities'>,
  entityId: number | undefined,
): Promise<boolean> {
  const jar = await cookies();
  if (entityId === undefined) {
    jar.delete(ACTIVE_ENTITY_COOKIE);
    return true;
  }
  if (!access.entities.some((e) => e.entityId === entityId)) return false;
  jar.set(ACTIVE_ENTITY_COOKIE, String(entityId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  return true;
}
