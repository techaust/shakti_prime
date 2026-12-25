// A person with one role in one company and another in the next, as the session's own functions work
// out their principal, and a read run as them on both pools.
import type { Principal, StaffRoleKey } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { asPrincipalOn, createTestUser, principalFor, SWEEP_POOLS } from '@shakti/db/testing';
import { expect } from 'vitest';
import {
  principalForAll,
  principalForEntity,
  type UserAccess,
} from '../../src/auth/resolve-principal';

export interface TwoRoles {
  /** With All companies chosen. */
  all: Principal;
  /** In one company, as a read that names it runs. */
  in: (entityId: number) => Principal;
}

/** A person of one role in company 1 and another in company 2, as the session works them out. */
export async function person(one: StaffRoleKey, two: StaffRoleKey): Promise<TwoRoles> {
  const roles = [
    { entityId: 1, roleKey: one },
    { entityId: 2, roleKey: two },
  ];
  const user = await createTestUser(roles);
  const access: UserAccess = {
    status: 'active',
    theme: 'system',
    contrast: 'standard',
    name: 'Two roles',
    email: user.email,
    twoFactorEnabled: true,
    entities: roles.map((r) => ({
      entityId: r.entityId,
      entityName: `Company ${String(r.entityId)}`,
      roleKey: r.roleKey,
      teamId: null,
      grants: principalFor(r.roleKey).permissions,
    })),
  };
  const start = { ...principalFor(one, [1, 2]), id: user.id };
  const all = principalForAll(start, access);
  if (all === undefined) throw new Error('no company');
  return {
    all,
    in: (entityId) => {
      const there = principalForEntity(all, access, entityId);
      if (there === undefined) throw new Error('no role there');
      return there;
    },
  };
}

/** The same read on both pools, which answer alike. */
export async function read<T>(
  who: Principal,
  query: (ctx: RequestContext) => Promise<T>,
): Promise<T> {
  const answers: T[] = [];
  for (const pool of SWEEP_POOLS) answers.push(await asPrincipalOn(who, pool, query));
  expect(answers[1]).toEqual(answers[0]);
  return answers[0] as T;
}
