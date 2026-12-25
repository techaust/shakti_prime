// Admin › Roles (docs/03-roadmap-appendix/phase1.md §6.2): the words for a permission and a scope, and what a
// role editor's choices change. Pure functions, so the screen, the Activity log and their tests
// share them. Browser code: types only from the contracts.

import type { PermissionKey, RolePermissionDto, Scope } from '@shakti/contracts';
import { COST_PERMISSION_KEYS, SCOPE_VALUES } from './contract-values';

/** The choices of the scope picker, narrowest first; `none` means the role lacks the permission. */
export const SCOPE_CHOICES = ['none', 'own', 'team', 'entity', 'all'] as const;
export type ScopeChoice = (typeof SCOPE_CHOICES)[number];

/** The key of a permission's plain name under `adminRoles.permissions`: dots become underscores. */
export function permissionMessageKey(key: string): string {
  return key.replaceAll('.', '_');
}

/** Whether a scope code is one the picker names. */
export function isScopeChoice(value: string): value is ScopeChoice {
  return (SCOPE_CHOICES as readonly string[]).includes(value);
}

/**
 * The warning a permission carries on the editor: the two cost permissions show costs or what
 * suppliers charge (CLAUDE.md, cost data isolation).
 */
export function costWarning(key: string): 'costWarning' | 'rateWarning' | undefined {
  const [cost, rate] = COST_PERMISSION_KEYS;
  if (key === cost) return 'costWarning';
  if (key === rate) return 'rateWarning';
  return undefined;
}

/** The picker's choices for a permission: not given, then the scopes it honours for the role. */
export function choicesFor(permission: Pick<RolePermissionDto, 'scopes'>): ScopeChoice[] {
  return ['none', ...SCOPE_VALUES.filter((s) => permission.scopes.includes(s))];
}

export type Choices = Readonly<Record<string, ScopeChoice>>;

/** The role's grants as the editor starts them. */
export function initialChoices(permissions: readonly RolePermissionDto[]): Choices {
  return Object.fromEntries(permissions.map((p) => [p.key, p.scope ?? 'none']));
}

/** A permission whose choice differs from the one saved. */
export interface ChangedChoice {
  key: PermissionKey;
  was: ScopeChoice;
  now: ScopeChoice;
}

/** What the choices change against the saved grants, in catalogue order. */
export function changedChoices(
  permissions: readonly RolePermissionDto[],
  saved: Choices,
  chosen: Choices,
): ChangedChoice[] {
  return permissions.flatMap(({ key }) => {
    const was = saved[key] ?? 'none';
    const now = chosen[key] ?? was;
    return now === was ? [] : [{ key, was, now }];
  });
}

/** The views of one role: what it can do, what it is not given, and what is not its to choose. */
export type RoleView = 'can' | 'not' | 'locked';

/**
 * The view a permission stands in. It follows the saved role, so one that is being changed stays
 * where the person found it until the change is saved.
 */
export function roleViewOf(
  permission: Pick<RolePermissionDto, 'key' | 'locked'>,
  saved: Choices,
): RoleView {
  if (permission.locked !== null) return 'locked';
  return (saved[permission.key] ?? 'none') === 'none' ? 'not' : 'can';
}

/** The grant set the command receives: every permission with a scope, in catalogue order. */
export function grantsOf(
  permissions: readonly RolePermissionDto[],
  chosen: Choices,
): { permission: PermissionKey; scope: Scope }[] {
  return permissions.flatMap((p) => {
    const choice = chosen[p.key] ?? 'none';
    return choice === 'none' ? [] : [{ permission: p.key, scope: choice }];
  });
}

/** The permissions grouped by module, keeping the catalogue's order of modules and permissions. */
export function byModule(
  permissions: readonly RolePermissionDto[],
): { module: string; permissions: RolePermissionDto[] }[] {
  const groups = new Map<string, RolePermissionDto[]>();
  for (const p of permissions) {
    const list = groups.get(p.module) ?? [];
    list.push(p);
    groups.set(p.module, list);
  }
  return [...groups.entries()].map(([module, list]) => ({ module, permissions: list }));
}
