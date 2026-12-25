import {
  hasGrant,
  PermissionGrantSchema,
  type PermissionGrant,
  type StaffRoleKey,
} from '@shakti/contracts';
import { HOME_SECTIONS, homeSections } from '../screens/home';

/**
 * Which marks of a help file hold for a reader (`helpFor()`). A mark is a permission's key, held at
 * any scope or as widely as the mark says (`projects.write:entity`), or a part of Home: Home shows those by the role a person has in each company they
 * view, so a line about one goes by the same.
 */
export function helpReader(
  grants: readonly PermissionGrant[],
  roles: readonly StaffRoleKey[],
): (mark: string) => boolean {
  const sections: readonly string[] = homeSections(roles);
  return (mark) => {
    const grant = grantOf(mark);
    return grant === undefined ? sections.includes(mark) : hasGrant(grants, grant.key, grant.scope);
  };
}

/** The permission a mark names, and how widely it must be held; undefined for a part of Home. */
function grantOf(mark: string): PermissionGrant | undefined {
  const [name, scope = 'own'] = mark.split(':');
  const grant = PermissionGrantSchema.safeParse({ key: name, scope });
  return grant.success ? grant.data : undefined;
}

/** Whether a help file may mark a line with it. */
export function isHelpMark(mark: string): boolean {
  return grantOf(mark) !== undefined || HOME_SECTIONS.some((s) => s === mark);
}
