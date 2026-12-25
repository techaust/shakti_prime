// Admin › People: which view its address asks for, and a person's roles in words. Pure functions.
import type { EntityRoleDto, PeopleView, UserCountsDto } from '@shakti/contracts';

/** The numbers among the counts; the others are the people *Needs you* names above its list. */
type PeopleCount = Exclude<keyof UserCountsDto, 'leftSignIns' | 'nightClosed'>;

/** The views as the page's tabs, in their order, with the count each shows. */
export const PEOPLE_TABS = {
  needs_you: 'needsYou',
  working: 'working',
  invited: 'invited',
  suspended: 'suspended',
  left: 'left',
  all: 'all',
} as const satisfies Record<PeopleView, PeopleCount>;

export function peopleView(value: unknown): PeopleView | undefined {
  return typeof value === 'string' && Object.hasOwn(PEOPLE_TABS, value)
    ? (value as PeopleView)
    : undefined;
}

/** What narrows the list, from its address. */
export interface PeopleFilters {
  q?: string;
  entityId?: number;
  roleKey?: string;
}

/** The address of a view under the same filters. */
export function peopleHref(view: PeopleView, filters: PeopleFilters): `/admin/users?${string}` {
  const query = new URLSearchParams({ view });
  if (filters.q !== undefined) query.set('q', filters.q);
  if (filters.entityId !== undefined) query.set('company', String(filters.entityId));
  if (filters.roleKey !== undefined) query.set('role', filters.roleKey);
  return `/admin/users?${query.toString()}`;
}

/** Each role a person holds once, with the companies they hold it in, in the order given. */
export function rolesHeld(
  entityRoles: readonly EntityRoleDto[],
): { roleKey: EntityRoleDto['roleKey']; places: { entityId: number; teamId: string | null }[] }[] {
  return [...new Set(entityRoles.map((r) => r.roleKey))].map((roleKey) => ({
    roleKey,
    places: entityRoles
      .filter((r) => r.roleKey === roleKey)
      .map(({ entityId, teamId }) => ({ entityId, teamId })),
  }));
}
