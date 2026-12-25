import { newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listOrderDealers } from '../../src/queries/sales/order-dealers';

// Who a dealer's order may be for. The dealers, tiers and lists are this file's own.
const tag = testTag(8);
const ids = { live: newId(), none: newId(), list: newId() };
let caller: Principal;
let lead: Principal;

async function dealer(
  name: string,
  who: Principal,
  teamId: string,
  options: { entityId?: number; type?: string; tierId?: string | null; archived?: boolean } = {},
): Promise<string> {
  const id = newId();
  const { entityId = 1, type = 'dealer', tierId = ids.live, archived = false } = options;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, tier_id, archived_at, created_by)
        values (${id}, ${type}, ${`${tag} ${name}`}, ${tierId}, ${archived ? new Date() : null}, ${who.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${id}, ${entityId}, ${who.id}, ${teamId}, ${who.id})`;
      await tx`insert into customer_sites (id, account_id, type, address, village, created_by)
        values (${newId()}, ${id}, 'factory', 'Station road', 'Dausa', ${who.id})`;
    }),
  );
  return id;
}

const found = async (who: Principal, input: object = {}) => {
  const answer = await listOrderDealers(
    who,
    (scope, read) => withRequestContext(who, scope, read),
    { q: tag, ...input },
  );
  return answer.dealers.map((d) => ({ ...d, name: d.name.replace(`${tag} `, '') }));
};
const names = async (who: Principal, input?: object) =>
  (await found(who, input)).map((d) => d.name);

beforeAll(async () => {
  const one = await createTestTeam(1, 'order dealers team 1');
  const two = await createTestTeam(2, 'order dealers team 2');
  caller = await createTestPrincipal('tele_caller_lc', [1], { teamId: one });
  lead = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: one },
      { entityId: 2, teamId: two },
    ],
  });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values
        (${ids.live}, ${`od_${tag.toLowerCase()}_a`}, 'Order dealers list'),
        (${ids.none}, ${`od_${tag.toLowerCase()}_b`}, 'Order dealers no list')`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_at, approved_by)
        values (${ids.list}, ${ids.live}, 1, 1, '2026-01-01', now(), ${caller.id})`;
    }),
  );
  const colleague = await createTestPrincipal('tele_caller_lc', [1], { teamId: one });
  await dealer('Balaji Pumps', caller, one);
  await dealer('Anand Traders', caller, one, { tierId: ids.none });
  await dealer('Chetan Stores', caller, one, { type: 'farm' });
  await dealer('Dinesh Pumps', caller, one, { archived: true });
  await dealer('Esha Motors', colleague, one);
  await dealer('Falna Pumps', await createTestPrincipal('tele_caller_lc', [2]), two, {
    entityId: 2,
  });
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const mine = tx`select id from accounts where name like ${`${tag} %`}`;
      await tx`delete from customer_sites where account_id in (${mine})`;
      await tx`delete from account_entities where account_id in (${mine})`;
      await tx`delete from accounts where name like ${`${tag} %`}`;
      await tx`delete from price_lists where id = ${ids.list}`;
      await tx`delete from price_tiers where id in ${tx([ids.live, ids.none])}`;
    }),
  );
  await closeDb();
});

describe('who a dealer’s order may be for', () => {
  it('are the live dealers the person may order for, by name, with their list', async () => {
    expect(await found(caller)).toMatchObject([
      { name: 'Anand Traders', tierName: 'Order dealers no list', listInUse: false },
      { name: 'Balaji Pumps', village: 'Dausa', tierName: 'Order dealers list', listInUse: true },
    ]);
  });

  it('are the team’s for its lead, in each company, and the company’s for its manager', async () => {
    const all = ['Anand Traders', 'Balaji Pumps', 'Esha Motors', 'Falna Pumps'];
    expect(await names(lead)).toEqual(all);
    expect(await names(lead, { entityId: 2 })).toEqual(['Falna Pumps']);
    expect(await names(await createTestPrincipal('general_manager', [1]))).toEqual(all.slice(0, 3));
    // The list of one company is not in use in another.
    expect((await found(lead, { entityId: 2 }))[0]?.listInUse).toBe(false);
  });

  it('are found by name or village', async () => {
    // The search also takes a name spelt almost so; one nothing like it finds none.
    expect(await names(caller, { q: `${tag} balaji` })).toContain('Balaji Pumps');
    expect(await names(caller, { q: 'xqzwvk' })).toEqual([]);
  });

  it('are refused to whoever makes no order, an agent’s kind and another company', async () => {
    for (const role of ['tele_caller_cc', 'inventory_manager', 'accounts'] as const) {
      await expect(found(await createTestPrincipal(role, [1])), role).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(found(caller, { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(found(await createTestVoicePrincipal('executive', [1]))).rejects.toMatchObject({
      details: { reason: 'people_only' },
    });
  });
});
