import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestUser,
  principalFor,
  testTag,
  type TestUser,
} from '@shakti/db/testing';
import {
  createEmployee,
  deactivateEmployee,
  executeCommand,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { closeLeftSignInsThen, runCloseLeftSignIns } from '../src/workers/hr/left-sign-ins';

// The night's closing of the sign-ins of people who left, outside a Next.js request: the command
// and the database are real. Whom it closes and whom it leaves is proved in packages/domain
// (person-leaves.test.ts).

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

const settings = WORKSHOP_DEFAULTS.hr as { signInAfterLeaving: 'tell' | 'close' };
const before = settings.signInAfterLeaving;
afterEach(() => {
  settings.signInAfterLeaving = before;
});

/** A person of the company who left long ago and can still sign in. */
async function gone(entityId: number): Promise<TestUser> {
  const user = await createTestUser([{ entityId, roleKey: 'store_manager' }], { password: true });
  const admin = await createTestUser([{ entityId, roleKey: 'hr_admin' }]);
  const hr = principalFor('hr_admin', [entityId], { id: admin.id });
  const { id } = await executeCommand(hr, {}, createEmployee, {
    entityId,
    userId: user.id,
    name: `Night run ${testTag(8)}`,
    joinedOn: '2024-04-01',
  });
  await executeCommand(hr, {}, deactivateEmployee, { id, leftOn: '2025-03-31' });
  return user;
}

const statusOf = async (id: string) => {
  const [row] = await asMigrator(
    (m) => m<{ status: string }[]>`select status from users where id = ${id}`,
  );
  return row?.status;
};

describe('the night run that closes the sign-ins of people who left', () => {
  it('does nothing while the Executives are only told', async () => {
    const person = await gone(1);
    const forget = vi.fn(() => Promise.resolve());
    expect(await runCloseLeftSignIns({ forget })).toBe(0);
    expect(forget).not.toHaveBeenCalled();
    expect(await statusOf(person.id)).toBe('active');
  });

  it('closes them in every company and forgets their access at once, even when the cache is away', async () => {
    settings.signInAfterLeaving = 'close';
    const people = [await gone(1), await gone(4)];
    const forgotten: string[] = [];
    const closed = await runCloseLeftSignIns({
      forget: (userId) => {
        forgotten.push(userId);
        return Promise.reject(new Error('the cache is away'));
      },
    });
    expect(closed).toBeGreaterThanOrEqual(2);
    for (const person of people) {
      expect(await statusOf(person.id)).toBe('offboarded');
      expect(forgotten).toContain(person.id);
    }
    // The run came twice.
    forgotten.length = 0;
    await runCloseLeftSignIns({ forget: (id) => Promise.resolve(void forgotten.push(id)) });
    for (const person of people) expect(forgotten).not.toContain(person.id);
  });

  it('goes on with the other companies when one fails, and then fails the call', async () => {
    settings.signInAfterLeaving = 'close';
    const [first, last] = [await gone(1), await gone(4)];
    const run = runCloseLeftSignIns({
      forget: (userId) => {
        if (userId === first.id) throw new Error('company 1 broke');
        return Promise.resolve();
      },
    });
    await expect(run).rejects.toThrow('company 1 broke');
    expect(await statusOf(last.id)).toBe('offboarded');
  });

  it("runs the night's other job whatever becomes of the closing, and then fails the call", async () => {
    settings.signInAfterLeaving = 'close';
    await gone(1);
    const job = vi.fn(() => Promise.resolve('done'));
    const broken = () => {
      throw new Error('the closing broke');
    };
    await expect(closeLeftSignInsThen(job, { forget: broken })).rejects.toThrow(
      'the closing broke',
    );
    expect(job).toHaveBeenCalledOnce();
    await expect(closeLeftSignInsThen(job)).resolves.toBe('done');
  });
});
