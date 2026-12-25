import type { Principal } from '@shakti/contracts';
import { closeDb, createTestUser, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTo, fromPageOf } from './support/from-page';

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
  it('answers each company in view with what the person last chose there', async () => {
    request.principal = person;
    expect(
      await savePresence({ entityId: 4, presence: 'present' }, fromPageOf(request.principal)),
    ).toMatchObject({ ok: true });
    expect(await ownPresences()).toEqual(
      answerTo(request.principal, {
        ok: true,
        data: [
          { entityId: 2, presence: 'away' },
          { entityId: 4, presence: 'present' },
        ],
      }),
    );
    request.principal = { ...person, entityIds: [4] };
    expect(await ownPresences()).toEqual(
      answerTo(request.principal, {
        ok: true,
        data: [{ entityId: 4, presence: 'present' }],
      }),
    );
  });

  it('answers nobody who is not signed in', async () => {
    expect(await ownPresences()).toMatchObject({ ok: false });
  });
});
