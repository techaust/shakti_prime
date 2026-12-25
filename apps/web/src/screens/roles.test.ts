import {
  PERMISSION_KEYS,
  permissionModule,
  ROLE_GRANT_LOCKS,
  type RolePermissionDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import {
  byModule,
  changedChoices,
  choicesFor,
  costWarning,
  grantsOf,
  initialChoices,
  isScopeChoice,
  permissionMessageKey,
  roleViewOf,
  SCOPE_CHOICES,
} from './roles';

const perm = (
  key: RolePermissionDto['key'],
  scope: RolePermissionDto['scope'],
): RolePermissionDto => ({
  key,
  module: permissionModule(key),
  scope,
  scopes: ['own', 'team', 'entity', 'all'],
  locked: null,
});

const catalogue: RolePermissionDto[] = [
  perm('crm.lead.read', 'team'),
  perm('crm.lead.write', 'own'),
  perm('crm.lead.assign', null),
  perm('pricing.read', 'entity'),
  perm('finance.cost.read', null),
];

describe('the role editor', () => {
  it('names every permission, module and scope in plain words', () => {
    const names = en.adminRoles.permissions as Record<string, string>;
    const modules = en.adminRoles.modules as Record<string, string>;
    for (const key of PERMISSION_KEYS) {
      expect(names[permissionMessageKey(key)], key).toBeTruthy();
      expect(modules[permissionModule(key)], key).toBeTruthy();
    }
    expect(Object.keys(names)).toHaveLength(PERMISSION_KEYS.length);
    for (const lock of ROLE_GRANT_LOCKS) {
      expect((en.adminRoles.locked as Record<string, string>)[lock]).toBeTruthy();
    }
    for (const choice of SCOPE_CHOICES) {
      expect((en.adminRoles.scope as Record<string, string>)[choice]).toBeTruthy();
    }
  });

  it('recognises the scope choices and nothing else', () => {
    expect(isScopeChoice('none')).toBe(true);
    expect(isScopeChoice('entity')).toBe(true);
    expect(isScopeChoice('company')).toBe(false);
  });

  it('warns on the two cost permissions only', () => {
    expect(costWarning('finance.cost.read')).toBe('costWarning');
    expect(costWarning('procurement.rate.read')).toBe('rateWarning');
    expect(costWarning('pricing.read')).toBeUndefined();
  });

  it('offers not given and then only the scopes the permission honours, narrowest first', () => {
    expect(choicesFor({ scopes: ['all', 'entity'] })).toEqual(['none', 'entity', 'all']);
    expect(choicesFor({ scopes: ['own'] })).toEqual(['none', 'own']);
    expect(choicesFor({ scopes: [] })).toEqual(['none']);
  });

  it('lists what the choices change, with what each was', () => {
    const saved = initialChoices(catalogue);
    expect(saved).toEqual({
      'crm.lead.read': 'team',
      'crm.lead.write': 'own',
      'crm.lead.assign': 'none',
      'pricing.read': 'entity',
      'finance.cost.read': 'none',
    });
    expect(changedChoices(catalogue, saved, saved)).toEqual([]);

    const chosen = {
      ...saved,
      'crm.lead.read': 'own',
      'crm.lead.write': 'all',
      'crm.lead.assign': 'team',
      'finance.cost.read': 'entity',
      'pricing.read': 'none',
    } as const;
    expect(changedChoices(catalogue, saved, chosen)).toEqual([
      { key: 'crm.lead.read', was: 'team', now: 'own' },
      { key: 'crm.lead.write', was: 'own', now: 'all' },
      { key: 'crm.lead.assign', was: 'none', now: 'team' },
      { key: 'pricing.read', was: 'entity', now: 'none' },
      { key: 'finance.cost.read', was: 'none', now: 'entity' },
    ]);
    expect(grantsOf(catalogue, chosen)).toEqual([
      { permission: 'crm.lead.read', scope: 'own' },
      { permission: 'crm.lead.write', scope: 'all' },
      { permission: 'crm.lead.assign', scope: 'team' },
      { permission: 'finance.cost.read', scope: 'entity' },
    ]);
  });

  it('keeps a changed permission in the view it was found in until it is saved', () => {
    const saved = initialChoices(catalogue);
    const at = (key: string, locked: 'costHolders' | null = null) =>
      roleViewOf({ key: key as 'crm.lead.read', locked }, saved);
    expect(at('crm.lead.read')).toBe('can');
    expect(at('crm.lead.assign')).toBe('not');
    expect(at('finance.cost.read', 'costHolders')).toBe('locked');
  });

  it('groups permissions by module in catalogue order', () => {
    expect(byModule(catalogue).map((g) => [g.module, g.permissions.length])).toEqual([
      ['crm', 3],
      ['pricing', 1],
      ['finance', 1],
    ]);
  });
});
