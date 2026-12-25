import {
  AGENT_PRINCIPAL_IDS,
  AGENT_ROLE_KEYS,
  hasGrant,
  newId,
  type Principal,
  ROLE_KEYS,
  type RoleKey,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  ALL_ENTITY_IDS,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  type EntityMatrixFixture,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
} from '../../src/testing/index';

// The ⌘K search's candidate lookups: app.customer_search_ranked(), app.project_search_ids(),
// app.dispatch_search_ids() and app.purchase_order_search_ids(), the Dispatch list's own,
// app.dispatch_find_ids(), and what a customer's name finds on Returns and leftovers,
// app.returned_from_customer(), and on Warranty claims, app.warranty_claims_of_customer(): security
// definers, most of which use the trigram indexes the policies keep a plain query from using. The
// oracle is the policies themselves: for every staff role acting in every company, as the person who
// owns the rows and as one who owns nothing, a lookup answers exactly the rows the same person reads.
// The rows are the role × company matrix's: one of each kind per company, its numbers under
// `MX<company>/`.

type Kind =
  | 'customers'
  | 'projects'
  | 'dispatches'
  | 'dispatchList'
  | 'returnedFrom'
  | 'claimsOf'
  | 'purchaseOrders';

const KINDS: Record<
  Kind,
  {
    signature: string;
    /** The lookup for a text, at most 200. */
    lookup: (text: string) => SQL;
    /** The same rows read under the policies. */
    readable: (pattern: string) => SQL;
    /** A text that finds the company's row. */
    text: (e: number) => string;
    /** Whether the lookup is for this person at all; anyone else is refused. */
    allowed: (p: Principal) => boolean;
    refusal: RegExp;
  }
> = {
  customers: {
    signature: 'app.customer_search_ranked(text, real, text, integer)',
    lookup: (text) => sql`app.customer_search_ranked(${text}::text, null, null, 200)`,
    readable: (pattern) =>
      sql`select distinct a.id from accounts a join account_entities ae on ae.account_id = a.id
           where a.name ilike ${pattern} and a.archived_at is null`,
    text: (e) => `matrix account ${String(e)}`,
    allowed: (p) =>
      hasGrant(p.permissions, 'crm.account.read', 'own') ||
      hasGrant(p.permissions, 'crm.lead.read', 'own'),
    refusal: /a person with crm.account.read or crm.lead.read is required/,
  },
  projects: {
    signature: 'app.project_search_ids(text, real, integer)',
    lookup: (text) => sql`app.project_search_ids(${text}::text, null, 200)`,
    readable: (pattern) => sql`select id from projects where project_no ilike ${pattern}`,
    text: (e) => `MX${String(e)}/PRJ/`,
    allowed: (p) => hasGrant(p.permissions, 'projects.read', 'own'),
    refusal: /a person with projects.read is required/,
  },
  dispatches: {
    signature: 'app.dispatch_search_ids(text, integer, integer)',
    lookup: (text) => sql`app.dispatch_search_ids(${text}::text, null, 200)`,
    readable: (pattern) =>
      sql`select d.id from dispatches d join delivery_challans c on c.dispatch_id = d.id
           where c.challan_no ilike ${pattern}`,
    text: (e) => `MX${String(e)}/DC/`,
    // Narrower than the read policy: an order's own reader opens no dispatch page.
    allowed: (p) =>
      hasGrant(p.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(p.permissions, 'inventory.dispatch.write', 'entity'),
    refusal: /a person with inventory.stock.read or inventory.dispatch.write is required/,
  },
  dispatchList: {
    signature: 'app.dispatch_find_ids(text, integer, real, smallint, text[], integer)',
    lookup: (text) => sql`app.dispatch_find_ids(${text}::text, null, null, null, null, 200)`,
    readable: (pattern) =>
      sql`select d.id from dispatches d join delivery_challans c on c.dispatch_id = d.id
           where c.challan_no ilike ${pattern}`,
    text: (e) => (e === undefined ? '/DC/2098-99/0001' : `MX${String(e)}/DC/`),
    allowed: (p) =>
      hasGrant(p.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(p.permissions, 'inventory.dispatch.write', 'entity'),
    refusal: /a person with inventory.stock.read or inventory.dispatch.write is required/,
  },
  returnedFrom: {
    signature: 'app.returned_from_customer(text)',
    lookup: (text) => sql`(select source_id as id from app.returned_from_customer(${text}::text))`,
    // No more than the lists tell: the customer that the row of each dispatch names to this person.
    readable: (pattern) =>
      sql`select f.dispatch_id as id
            from app.dispatch_order_facts(array(
                   select dispatch_id from stock_returns where dispatch_id is not null
                   union select source_id from surplus_pool where source_kind = 'dispatch')) f
           where f.customer_name ilike ${pattern}`,
    text: (e) => (e === undefined ? 'matrix account' : `matrix account ${String(e)}`),
    allowed: (p) =>
      hasGrant(p.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(p.permissions, 'inventory.dispatch.write', 'entity'),
    refusal: /a person with inventory.stock.read or inventory.dispatch.write is required/,
  },
  claimsOf: {
    signature: 'app.warranty_claims_of_customer(text)',
    lookup: (text) => sql`(select x as id from app.warranty_claims_of_customer(${text}::text) x)`,
    // No more than the claims' rows tell: the customer each names to this person.
    readable: (pattern) =>
      sql`select w.claim_id as id
            from app.warranty_claim_customers(array(select c.id from warranty_claims c)) w
           where w.customer_name ilike ${pattern}`,
    text: (e) => (e === undefined ? 'matrix account' : `matrix account ${String(e)}`),
    allowed: (p) =>
      hasGrant(p.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(p.permissions, 'inventory.warranty.write', 'entity'),
    refusal: /a person with inventory.stock.read or inventory.warranty.write is required/,
  },
  purchaseOrders: {
    signature: 'app.purchase_order_search_ids(text, integer)',
    lookup: (text) => sql`app.purchase_order_search_ids(${text}::text, 200)`,
    readable: (pattern) => sql`select id from purchase_orders where po_no ilike ${pattern}`,
    text: (e) => `MX${String(e)}/PO/`,
    allowed: (p) =>
      hasGrant(p.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(p.permissions, 'procurement.po.write', 'entity'),
    refusal: /a person with inventory.stock.read or procurement.po.write is required/,
  },
};
const EACH_KIND = Object.keys(KINDS) as Kind[];

let fx: EntityMatrixFixture;
/** A person who owns none of the rows, is on no project and in no team. */
let stranger: Principal;

beforeAll(async () => {
  fx = await entityMatrixFixture();
  stranger = await createTestPrincipal('hr_admin');
});
afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const owner = (role: RoleKey, e: number): Principal => {
  const teamId = fx.teamIds[e];
  return principalFor(role, [e], { id: fx.ownerId, ...(teamId === undefined ? {} : { teamId }) });
};

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

const lookup = (kind: Kind, text: string) => sql`select id from ${KINDS[kind].lookup(text)} as id`;

async function ids(who: Principal, query: SQL): Promise<string[]> {
  return asPrincipal(who, async ({ tx }) => {
    const rows = (await tx.execute(query)) as unknown as { id: string }[];
    return rows.map((r) => r.id).sort();
  });
}

describe.each(EACH_KIND)('the lookup of %s', (kind) => {
  const { signature, readable, text, allowed, refusal } = KINDS[kind];

  it('only the request roles may call it, a definer with an empty search path', async () => {
    const [row] = await withoutContext(sql`
      select has_function_privilege('app_user', ${signature}, 'execute') as app,
             has_function_privilege('app_reader', ${signature}, 'execute') as reader,
             has_function_privilege('auth_service', ${signature}, 'execute') as auth,
             has_function_privilege('outbox_publisher', ${signature}, 'execute') as outbox,
             has_function_privilege('readonly_reporter', ${signature}, 'execute') as reporter,
             has_function_privilege('public', ${signature}, 'execute') as pub,
             p.prosecdef as definer, p.proconfig as config
        from pg_proc p where p.oid = ${signature}::regprocedure`);
    expect(row).toMatchObject({
      app: true,
      reader: true,
      auth: false,
      outbox: false,
      reporter: false,
      pub: false,
      definer: true,
    });
    expect(row?.config).toContain('search_path=""');
  });

  it('refuses an agent, a voice session, the system and a connection with no request', async () => {
    const machines: [RoleKey, string][] = [
      ...AGENT_ROLE_KEYS.map((role): [RoleKey, string] => [role, AGENT_PRINCIPAL_IDS[role]]),
      ['system:workers', SYSTEM_WORKERS_PRINCIPAL_ID],
    ];
    for (const [role, id] of machines) {
      // Holding even an Executive's grants, so only its being no person refuses it.
      const { permissions } = principalFor('executive', [1]);
      const who = { ...principalFor(role, [1], { id }), permissions };
      expect(await failure(ids(who, lookup(kind, text(1)))), role).toMatch(refusal);
    }
    const voice = await createTestVoicePrincipal('executive', [1]);
    expect(await failure(ids(voice, lookup(kind, text(1))))).toMatch(refusal);
    expect(await failure(withoutContext(lookup(kind, text(1))))).toMatch(refusal);
  });

  it('answers each role in each company what the policies let the same person read', async () => {
    let answered = 0;
    for (const role of ROLE_KEYS.filter((r) => !r.includes(':'))) {
      for (const e of ALL_ENTITY_IDS) {
        for (const who of [owner(role, e), principalFor(role, [e], { id: stranger.id })]) {
          const label = `${role} in ${String(e)}, ${who.id === fx.ownerId ? 'owner' : 'stranger'}`;
          // Each company's rows by their own text: a lookup answers 200 at most, and other files'
          // rows have the same numbers after the company's code.
          for (const company of ALL_ENTITY_IDS) {
            const words = text(company);
            if (!allowed(who)) {
              expect(await failure(ids(who, lookup(kind, words))), label).toMatch(refusal);
              continue;
            }
            const found = await ids(who, lookup(kind, words));
            expect(found, `${label}, ${words}`).toEqual(await ids(who, readable(`%${words}%`)));
            answered += found.length;
          }
        }
      }
    }
    expect(answered).toBeGreaterThan(0);
  });

  it('keeps to the companies of the request, and to the text', async () => {
    const executive = (entityIds: number[]) => ({ ...owner('executive', 1), entityIds });
    const one = await ids(executive([1]), lookup(kind, text(1)));
    expect(one.length).toBeGreaterThan(0);
    expect(await ids(executive([2]), lookup(kind, text(3)))).toEqual([]);
    const third = await ids(executive([1, 3]), lookup(kind, text(3)));
    expect(third.length).toBeGreaterThan(0);
    expect(third.some((x) => one.includes(x))).toBe(false);
    // A typed wildcard is the character itself.
    const wild = text(1).replace('1', '_');
    expect(await ids(executive([1]), lookup(kind, wild))).toEqual([]);
  });

  it('answers the reader pool as it answers app_user', async () => {
    const who = owner('general_manager', 1);
    const fromReader = await withRequestContext(
      who,
      { entityIds: [1] },
      async ({ tx }) => {
        const rows = (await tx.execute(lookup(kind, text(1)))) as unknown as { id: string }[];
        return rows.map((r) => r.id).sort();
      },
      { reader: true },
    );
    expect(fromReader).toEqual(await ids(who, lookup(kind, text(1))));
    expect(fromReader.length).toBeGreaterThan(0);
  });
});

describe('the similarity a lookup sets', () => {
  it('is put back after the call, so no later match of the request is changed', async () => {
    const who = owner('executive', 1);
    for (const call of [
      sql`select count(*) from app.customer_search_ranked('matrix acount', 0.4, null, 8)`,
      sql`select count(*) from app.project_search_ids('matrix acount', 0.4, 8)`,
      sql`select count(*) from app.dispatch_find_ids('matrix acount', null, 0.4, null, null, 8)`,
    ]) {
      const kept = await asPrincipal(who, async ({ tx }) => {
        await tx.execute(sql`select set_config('pg_trgm.word_similarity_threshold', '0.45', true)`);
        await tx.execute(call);
        const [row] = (await tx.execute(
          sql`select current_setting('pg_trgm.word_similarity_threshold') as kept`,
        )) as unknown as { kept: string }[];
        return row?.kept;
      });
      expect(kept).toBe('0.45');
    }
  });

  it('finds the dispatches of an order by its number or its customer, in one company and state', async () => {
    const who = { ...owner('executive', 1), entityIds: [1, 3] };
    const find = (text: string, entity: number | null, states: string[] | null) =>
      ids(
        who,
        sql`select id from app.dispatch_find_ids(${text}::text, null, 0.4, ${entity}::smallint,
              ${states === null ? null : `{${states.join(',')}}`}::text[], 200) as id`,
      );
    const readable = (e: number, state: string | null) =>
      ids(
        who,
        sql`select d.id from dispatches d join sales_orders so on so.id = d.sales_order_id
              join accounts a on a.id = so.account_id
             where a.name = ${`matrix account ${String(e)}`} and d.entity_id = ${e}
               and (${state}::text is null or d.state = ${state})`,
      );
    const own = await readable(1, null);
    expect(own.length).toBeGreaterThan(0);
    expect(await find('matrix account 1', 1, null)).toEqual(own);
    // Close in spelling, and never a company outside the request or beside the one named.
    expect(await find('matrix acount 1', 1, null)).toEqual(own);
    expect(await find('matrix account 1', 2, null)).toEqual([]);
    const across = await find('matrix account', null, null);
    expect(across).toEqual([...own, ...(await readable(3, null))].sort());
    const [state] = (await asPrincipal(who, ({ tx }) =>
      tx.execute(sql`select state from dispatches where id = ${own[0]}`),
    )) as unknown as { state: string }[];
    expect(await find('matrix account 1', 1, [state?.state ?? ''])).toEqual(
      await readable(1, state?.state ?? ''),
    );
    expect(await find('matrix account 1', 1, [])).toEqual([]);
  });

  it('finds a dispatch by its own number only when asked for one', async () => {
    const who = owner('executive', 1);
    const byNumber = await ids(
      who,
      sql`select id from app.dispatch_search_ids('9001', 9001, 200) as id`,
    );
    const rows = await ids(who, sql`select id from dispatches where dispatch_no = 9001`);
    expect(byNumber).toEqual(rows);
    expect(rows.length).toBeGreaterThan(0);
    expect(
      await ids(who, sql`select id from app.dispatch_search_ids(${newId()}, null, 200) as id`),
    ).toEqual([]);
  });
});
