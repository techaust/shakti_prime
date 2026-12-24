import { newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  stageId,
  testPhone,
  testTag,
} from '../../src/testing/index';

/**
 * The person a lead names (`opportunities.contact_id`, docs/runs/phase7/fu-lead-asker.md, points 1
 * and 4): one of the lead's own customer when it is written, by whichever role; changed by no
 * request; and no one parts the two afterwards. A stranger's id and one that does not exist are
 * refused alike.
 */

afterAll(closeDb);

const tag = testTag(8);
const PIPELINE = PIPELINE_SEED[0]?.id ?? '';
let gm: Principal;

interface Someone {
  account: string;
  person: string;
}
let ours: Someone;
let another: Someone;
let elsewhere: Someone;

async function customer(name: string, entityId: number): Promise<Someone> {
  const c = { account: newId(), person: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${c.account}, 'farm', ${`${name} ${tag}`}, ${gm.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${c.account}, ${entityId}, ${gm.id})`;
      await tx`insert into contacts (id, name, created_by) values (${c.person}, ${`${name} ${tag}`}, ${gm.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${c.person}, ${`+91${testPhone()}`}, true, ${gm.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${c.account}, ${c.person}, 'owner', ${gm.id})`;
    }),
  );
  return c;
}

beforeAll(async () => {
  gm = await createTestPrincipal('general_manager', [1]);
  ours = await customer('Ours', 1);
  another = await customer('Another', 1);
  elsewhere = await customer('Elsewhere', 2);
});

interface Refusal {
  code: string | undefined;
  constraint: string | undefined;
  message: string;
}

async function failure(work: Promise<unknown>): Promise<Refusal> {
  try {
    await work;
  } catch (error) {
    const e = ((error as { cause?: unknown }).cause ?? error) as {
      code?: string;
      constraint_name?: string;
      message: string;
    };
    return { code: e.code, constraint: e.constraint_name, message: e.message };
  }
  throw new Error('it was not refused');
}

const as = (who: Principal, query: SQL) =>
  asPrincipal(who, async ({ tx }) => [...(await tx.execute(query))] as Record<string, unknown>[]);

const insert = (id: string, account: string, person: string | null) =>
  sql`insert into opportunities (id, entity_id, account_id, contact_id, pipeline_id, stage_id, owner_id, created_by)
      values (${id}, 1, ${account}, ${person}, ${PIPELINE}, ${stageId(1, 1)}, ${gm.id}, ${gm.id})`;

const personOf = async (lead: string) =>
  (
    await asMigrator(
      (m) => m<{ person: string | null }[]>`
        select contact_id as person from opportunities where id = ${lead}`,
    )
  )[0]?.person;

describe('the person a lead names', () => {
  it('is one of its own customer; a stranger and no one at all are refused alike', async () => {
    const lead = newId();
    await as(gm, insert(lead, ours.account, ours.person));
    expect(await personOf(lead)).toBe(ours.person);
    await as(gm, insert(newId(), ours.account, null));

    for (const [who, person] of [
      ['a person of another customer', another.person],
      ['a person of another company', elsewhere.person],
      ['no one', newId()],
    ] as const) {
      const refused = await failure(as(gm, insert(newId(), ours.account, person)));
      expect({ ...refused, message: refused.message.replaceAll(person, 'X') }, who).toEqual({
        code: '23503',
        constraint: 'opportunities_contact_account_check',
        message: `contact X does not belong to account ${ours.account}`,
      });
    }
  });

  it('is changed by no request, and to no stranger by the owner of the table either', async () => {
    const lead = newId();
    await as(gm, insert(lead, ours.account, ours.person));
    for (const change of [
      sql`update opportunities set contact_id = null where id = ${lead}`,
      sql`update opportunities set contact_id = ${another.person} where id = ${lead}`,
      sql`update opportunities set contact_id = contact_id where id = ${lead}`,
    ]) {
      expect((await failure(as(gm, change))).code).toBe('42501');
    }
    for (const person of [another.person, elsewhere.person, newId()]) {
      expect(
        await failure(
          asMigrator((m) => m`update opportunities set contact_id = ${person} where id = ${lead}`),
        ),
      ).toMatchObject({ code: '23503', constraint: 'opportunities_contact_account_check' });
    }
    // A lead that goes to another customer leaves its person behind, or stays.
    expect(
      await failure(
        asMigrator(
          (m) => m`update opportunities set account_id = ${another.account} where id = ${lead}`,
        ),
      ),
    ).toMatchObject({ constraint: 'opportunities_contact_account_check' });
    expect(await personOf(lead)).toBe(ours.person);
  });

  it('is not asked about again when only the site changes, as after an erasure took the person off', async () => {
    const c = await customer('Leaving', 1);
    const [lead, site] = [newId(), newId()];
    await as(gm, insert(lead, c.account, c.person));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into customer_sites (id, account_id, type, address, created_by)
          values (${site}, ${c.account}, 'borewell', ${`${tag} road`}, ${gm.id})`;
        await tx`delete from account_contacts where account_id = ${c.account} and contact_id = ${c.person}`;
        await tx`update opportunities set site_id = ${site} where id = ${lead}`;
        await tx`update opportunities set contact_id = contact_id, account_id = account_id where id = ${lead}`;
      }),
    );
    expect(await personOf(lead)).toBe(c.person);
  });

  it('stays on the customer: no request moves a person from one to another', async () => {
    const lead = newId();
    await as(gm, insert(lead, ours.account, ours.person));
    const mine = sql`account_id = ${ours.account} and contact_id = ${ours.person}`;
    for (const change of [
      sql`update account_contacts set account_id = ${another.account} where ${mine}`,
      sql`update account_contacts set contact_id = ${another.person} where ${mine}`,
      sql`delete from account_contacts where ${mine}`,
    ]) {
      expect((await failure(as(gm, change))).code).toBe('42501');
    }
    // What the person is to the customer may still be changed.
    expect(
      await as(
        gm,
        sql`update account_contacts set role = 'owner', updated_by = ${gm.id} where ${mine} returning role`,
      ),
    ).toEqual([{ role: 'owner' }]);
  });
});
