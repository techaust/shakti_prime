import { AGENT_PRINCIPAL_IDS, newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  inLetters,
  principalFor,
  SWEEP_POOLS,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { raiseWarrantyClaim } from '../../src/commands/inventory/warranty';
import { listClaimWork } from '../../src/queries/inventory/claim-work';
import { getWarrantyClaim } from '../../src/queries/inventory/warranty';
import { reservationFixture } from '../stock/reservation-fixture';
import { run } from '../stock/returns-fixture';
import { person, read } from '../stock/two-roles';
import { everyPage } from '../stock/work-fixture';

// Whose claim it is, for a person with one role in one company and another in the next, and for each
// role of one (vs-returns). Over both companies a request carries only the rights held in each, so
// the right to read customers can be missing there: a claim still names its customer to whoever reads
// the claims of its company, as a return and a dispatch do, and to nobody else.

const [ONE, TWO, THREE] = [1, 2, 3];
const VILLAGE = 'Sarangpura';
const farms: Record<number, string> = {};
const claims: Record<number, string> = {};
/** In every farm's name here, and in no other. */
let tag = '';

const farm = (e: number) => farms[e] ?? '';
const claim = (e: number) => claims[e] ?? '';
const named = (e: number) => ({ customerName: farm(e), village: VILLAGE });

beforeAll(async () => {
  // No digit in it: another suite looks for a claim by its number, among the names too.
  tag = `Dhani ${inLetters(newId().slice(-10))}`;
  for (const e of [ONE, TWO, THREE]) {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, `30220${String(e)}`);
    farms[e] = `${tag} ${inLetters(String(e))}`;
    await asMigrator(async (m) => {
      await m`update accounts set name = ${farm(e)} where id = ${f.account}`;
      await m`update customer_sites set village = ${VILLAGE} where id = ${f.site}`;
    });
    const made = await run<{ id: string }>(manager, raiseWarrantyClaim, {
      entityId: e,
      accountId: f.account,
      siteId: f.site,
      reportedFault: 'No water at all',
    });
    claims[e] = made.id;
  }
}, 120_000);

afterAll(closeDb);

/** The claims of this file a person reads, with whom each is named for; the same on both pools. */
const rows = async (who: Principal, input: { q?: string; entityId?: number } = {}) => {
  const found = await read(who, (ctx) =>
    everyPage((cursor) => listClaimWork(ctx, { view: 'with_us', limit: 100, cursor, ...input })),
  );
  return Object.fromEntries(
    found.flatMap((r) =>
      r.id === claims[r.entityId]
        ? [[r.entityId, { customerName: r.customerName, village: r.village }]]
        : [],
    ),
  );
};

describe.each<[StaffRoleKey, StaffRoleKey]>([
  ['inventory_manager', 'store_manager'],
  ['store_manager', 'inventory_manager'],
])('a person who is %s in one company and %s in the next', (one, two) => {
  it('reads whose claim it is over both companies, and finds it by the name', async () => {
    const { all } = await person(one, two);
    const both = { [ONE]: named(ONE), [TWO]: named(TWO) };
    expect(await rows(all)).toEqual(both);
    expect(await rows(all, { q: tag.toUpperCase() })).toEqual(both);
    expect(await rows(all, { q: farm(TWO) })).toEqual({ [TWO]: named(TWO) });
  });

  it('reads and finds the same with one of them chosen, and on the claim’s own page', async () => {
    const who = await person(one, two);
    for (const e of [ONE, TWO]) {
      expect(await rows(who.in(e), { entityId: e })).toEqual({ [e]: named(e) });
      expect(await rows(who.in(e), { entityId: e, q: tag })).toEqual({ [e]: named(e) });
      const page = await read(who.in(e), (ctx) =>
        getWarrantyClaim(ctx, { entityId: e, claimId: claim(e) }),
      );
      expect(page).toMatchObject({ account: { name: farm(e) }, site: { village: VILLAGE } });
    }
  });
});

describe('who is told no customer', () => {
  it('a person without the claims of a company, of that company’s', async () => {
    const who = await person('inventory_manager', 'tele_caller_cc');
    expect(await rows(who.in(ONE), { q: tag })).toEqual({ [ONE]: named(ONE) });
    for (const input of [{}, { q: tag }, { entityId: TWO, q: tag }]) {
      await expect(rows(who.all, input)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(rows(who.in(TWO), { q: tag })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      read(who.in(TWO), (ctx) => getWarrantyClaim(ctx, { entityId: TWO, claimId: claim(TWO) })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('anyone, of a company that is not theirs', async () => {
    const { all } = await person('inventory_manager', 'store_manager');
    expect(await rows(all, { q: farm(THREE) })).toEqual({});
  });

  it('whoever asks the database itself, beyond the claims they read', async () => {
    const ids = `{${[ONE, TWO, THREE].map(claim).join(',')}}`;
    const asked = async (who: Principal) => {
      const answers = [];
      for (const pool of SWEEP_POOLS) {
        answers.push(
          await asPrincipalOn(who, pool, async ({ tx }) => {
            const facts = (await tx.execute(
              sql`select claim_id as id, customer_name as name, village
                    from app.warranty_claim_customers(${ids}::uuid[])`,
            )) as unknown as { id: string; name: string; village: string }[];
            const found = (await tx.execute(
              sql`select x as id from app.warranty_claims_of_customer(${tag}) x`,
            )) as unknown as { id: string }[];
            return { facts: [...facts], found: found.map((r) => r.id).sort() };
          }),
        );
      }
      expect(answers[1]).toEqual(answers[0]);
      return answers[0];
    };
    expect(await asked(await createTestPrincipal('store_manager', [TWO]))).toEqual({
      facts: [{ id: claim(TWO), name: farm(TWO), village: VILLAGE }],
      found: [claim(TWO)],
    });
    const { permissions } = principalFor('executive', [ONE]);
    for (const who of [
      // No right to the claims, whatever customers they read.
      await createTestPrincipal('tele_caller_cc', [ONE]),
      await createTestPrincipal('sales_team_lead', [ONE]),
      await createTestPrincipal('hr_admin', [ONE]),
      // No person, whatever rights they came with.
      {
        ...principalFor('agent:chief', [ONE], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
        permissions,
      },
      await createTestVoicePrincipal('executive', [ONE]),
    ]) {
      await expect(asked(who), who.roleKey).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });
});
