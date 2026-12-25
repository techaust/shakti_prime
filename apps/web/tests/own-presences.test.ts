import type { Principal } from '@shakti/contracts';
import { closeDb, createTestUser, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Taking new leads in the person's menu: what `savePresence` keeps for a company, `ownPresences`
// answers for every company in view. The caller's session is the stand-in.

const request: { principal: Principal | undefined } = { principal: undefined };
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
}));
const { ownPresences, savePresence } = await import('../src/actions/handover');

let person: Principal;

beforeAll(async () => {
  const roles = [2, 4].map((entityId) => ({ entityId, roleKey: 'store_manager' as const }));
  person = principalFor('store_manager', [2, 4], { id: (await createTestUser(roles)).id });
});
afterAll(closeDb);
beforeEach(() => {
  request.principal = undefined;
});

describe('ownPresences', () => {
  // A store manager converts no leads, so nobody has to set them to take qualified ones.
  it('answers each company in view with what the person last chose there', async () => {
    request.principal = person;
    expect(await savePresence({ entityId: 4, presence: 'present' })).toMatchObject({ ok: true });
    expect(await ownPresences()).toEqual({
      ok: true,
      data: [
        { entityId: 2, presence: 'away', notSet: false },
        { entityId: 4, presence: 'present', notSet: false },
      ],
    });
    request.principal = { ...person, entityIds: [4] };
    expect(await ownPresences()).toEqual({
      ok: true,
      data: [{ entityId: 4, presence: 'present', notSet: false }],
    });
  });

  it('answers nobody who is not signed in', async () => {
    expect(await ownPresences()).toMatchObject({ ok: false });
  });
});
