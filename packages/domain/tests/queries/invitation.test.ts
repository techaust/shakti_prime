import { asPrincipal, closeDb, createTestPrincipal, createTestUser } from '@shakti/db/testing';
import { listEntities } from '../../src/queries/org/list-entities';
import { afterAll, describe, expect, it } from 'vitest';
import { invitationFacts } from '../../src/queries/admin/invitation';

afterAll(closeDb);

describe('invitationFacts, what an invitation’s email says besides the link', () => {
  it('names the inviter, and each company of the person with their role there, in the companies’ order', async () => {
    const executive = await createTestPrincipal('executive');
    const user = await createTestUser([
      { entityId: 3, roleKey: 'store_manager' },
      { entityId: 1, roleKey: 'accounts' },
    ]);
    const { facts, companies } = await asPrincipal(executive, async (ctx) => ({
      facts: await invitationFacts(ctx, user.id),
      companies: await listEntities(ctx),
    }));
    const brand = (id: number) => companies.find((c) => c.id === id)?.brandName;
    expect(facts.invitedBy).toMatch(/\S/);
    expect(facts.companies).toEqual([
      { name: brand(1), role: 'accounts' },
      { name: brand(3), role: 'store_manager' },
    ]);
  });

  it('is refused to everyone who may not invite', async () => {
    const user = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    for (const role of ['general_manager', 'accounts', 'tele_caller_cc'] as const) {
      const caller = await createTestPrincipal(role);
      await expect(
        asPrincipal(caller, (ctx) => invitationFacts(ctx, user.id)),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
