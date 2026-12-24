import {
  hasGrant,
  PermissionKeySchema,
  type PermissionGrant,
  type StaffRoleKey,
} from '@shakti/contracts';
import { HOME_SECTIONS, homeSections } from '../screens/home';

/**
 * Which marks of a help file hold for a reader (`helpFor()`). A mark is a permission's key, held at
 * any scope, or a part of Home: Home shows those by the role a person has in each company they
 * view, so a line about one goes by the same.
 */
export function helpReader(
  grants: readonly PermissionGrant[],
  roles: readonly StaffRoleKey[],
): (mark: string) => boolean {
  const sections: readonly string[] = homeSections(roles);
  return (mark) => {
    const key = PermissionKeySchema.safeParse(mark);
    return key.success ? hasGrant(grants, key.data, 'own') : sections.includes(mark);
  };
}

/** Whether a help file may mark a line with it. */
export function isHelpMark(mark: string): boolean {
  return PermissionKeySchema.safeParse(mark).success || HOME_SECTIONS.some((s) => s === mark);
}
