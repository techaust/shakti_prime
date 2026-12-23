import { hasGrant, newId, PERMISSION_KEYS, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/index';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  ROLE_SEED,
  stageId,
  testPhone,
} from '../../src/testing/index';

// A right that cannot be decided is refused (docs/runs/phase7/fu-scope-null.md, SECURITY §4). A
// team lead who views All companies, or to whom nobody gave a team in the company, carries no
// team, so whether a row is their team's cannot be told: every definer that refuses with
// `not app.scope_ok(...)` must refuse another team's row there, as it does where the team is
// known. Each is called directly, as the last line before the data.

afterAll(closeDb);

let teamOne: string;
let teamTwo: string;
let colleague: Principal;
let gm: Principal;
/** A Sales Team Lead of companies 1 and 2 under All companies: their teams known, none acting. */
let everywhere: Principal;
/** A Sales Team Lead of company 1 whom nobody gave a team there, as one just invited is. */
let teamless: Principal;

interface Customer {
  account: string;
  lead: string;
  phone: string;
}

/** A customer of company 1 with one contact and one lead, each held by whom it names. */
async function customer(
  holder: Principal,
  team: string,
  lead: { owner: Principal; team: string } = { owner: holder, team },
): Promise<Customer> {
  const made = { account: newId(), lead: newId(), phone: `+91${testPhone()}` };
  const contact = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${made.account}, 'farm', 'scope without a team customer', ${holder.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${made.account}, 1, ${holder.id}, ${team}, ${holder.id})`;
      await tx`insert into contacts (id, name, created_by)
        values (${contact}, 'scope without a team contact', ${holder.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${made.account}, ${contact}, 'owner', ${holder.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${contact}, ${made.phone}, true, ${holder.id})`;
    }),
  );
  await leadOf(made.account, lead.owner, lead.team, made.lead);
  return made;
}

async function leadOf(
  account: string,
  owner: Principal,
  team: string,
  id = newId(),
): Promise<string> {
  await asMigrator(
    (m) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
               team_id, created_by)
             select ${id}, 1, ${account}, p.id, ${stageId(1, 1)}, ${owner.id}, ${team}, ${owner.id}
               from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`,
  );
  return id;
}

async function ask<T>(who: Principal, query: SQL, entityIds?: readonly number[]): Promise<T[]> {
  return withRequestContext(
    who,
    entityIds === undefined ? {} : { entityIds },
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
  );
}

async function status(who: Principal, call: SQL, entityIds?: readonly number[]): Promise<string> {
  const [row] = await ask<{ status: string }>(who, sql`select ${call} as status`, entityIds);
  if (row === undefined) throw new Error('the definer gave no answer');
  return row.status;
}

const merge = (id: string, kept: string, merged: string): SQL =>
  sql`app.merge_customers(${id}::uuid, ${kept}::uuid, ${merged}::uuid, 1::smallint, null::uuid) ->> 'status'`;
const undo = (id: string): SQL => sql`app.unmerge_customers(${id}::uuid) ->> 'status'`;
const mergeLeads = (kept: string, merged: string): SQL =>
  sql`app.merge_leads(${kept}::uuid, ${merged}::uuid, 1::smallint) ->> 'status'`;
const handOver = (lead: string, previous: string): SQL =>
  sql`(select h.status from app.hand_over_customer(${lead}::uuid, ${previous}::uuid) h)`;

async function accountOfLead(lead: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ account_id: string }[]>`select account_id from opportunities where id = ${lead}`,
  );
  if (row === undefined) throw new Error('no such lead');
  return row.account_id;
}

async function holderOf(account: string): Promise<string> {
  const [row] = await asMigrator(
    (m) =>
      m<
        { owner_id: string }[]
      >`select owner_id from account_entities where account_id = ${account} and entity_id = 1`,
  );
  if (row === undefined) throw new Error('no such relationship');
  return row.owner_id;
}

beforeAll(async () => {
  teamOne = await createTestTeam(1, 'scope without a team one');
  teamTwo = await createTestTeam(1, 'scope without a team two');
  const teamElsewhere = await createTestTeam(2, 'scope without a team elsewhere');
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId: teamTwo });
  gm = await createTestPrincipal('general_manager', [1]);
  everywhere = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: teamOne },
      { entityId: 2, teamId: teamElsewhere },
    ],
  });
  teamless = await createTestPrincipal('sales_team_lead', [1]);
});

describe('app.scope_ok() for a caller whose team is not known', () => {
  it('answers false for a row of a team, never null', async () => {
    const [row] = await ask<{ team: boolean | null; own: boolean | null; none: boolean | null }>(
      everywhere,
      sql`select app.scope_ok('crm.lead.write', ${colleague.id}::uuid, ${teamTwo}::uuid) as team,
                 app.scope_ok('crm.lead.write', ${everywhere.id}::uuid, ${teamTwo}::uuid) as own,
                 app.scope_ok('crm.lead.write', null::uuid, null::uuid) as none`,
    );
    expect(row).toEqual({ team: false, own: true, none: false });
  });

  it('answers false for no permission named, and with no person', async () => {
    const [none] = await ask<{ ok: boolean | null }>(
      everywhere,
      sql`select app.scope_ok(null::text, ${colleague.id}::uuid, ${teamTwo}::uuid) as ok`,
    );
    expect(none?.ok).toBe(false);
    const [nobody] = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'crm.lead.write:own', true)`;
        return tx<{ ok: boolean | null }[]>`
          select app.scope_ok('crm.lead.write', ${colleague.id}::uuid, ${teamTwo}::uuid) as ok`;
      }),
    );
    expect(nobody?.ok).toBe(false);
  });
});

describe('app.scope_ok() for every role', () => {
  it('says yes to what each role holds over the row and no to the rest, in one company and in all', async () => {
    const wrong: string[] = [];
    for (const { key: role } of ROLE_SEED) {
      const who = principalFor(role, [1, 2], { entityTeams: [{ entityId: 1, teamId: teamOne }] });
      const rows = [who.id, colleague.id, null].flatMap((owner) =>
        [teamOne, teamTwo, null].map((team) => ({ owner, team })),
      );
      for (const entityIds of [[1], [1, 2]]) {
        const acting = entityIds.length === 1 ? teamOne : undefined;
        const answers = await ask<{
          perm: (typeof PERMISSION_KEYS)[number];
          owner: string | null;
          team: string | null;
          ok: boolean | null;
        }>(
          who,
          sql`select p.perm, r.owner, r.team, app.scope_ok(p.perm, r.owner, r.team) as ok
                from unnest(${`{${PERMISSION_KEYS.join(',')}}`}::text[]) as p(perm),
                     jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as r(owner uuid, team uuid)`,
          entityIds,
        );
        expect(answers).toHaveLength(PERMISSION_KEYS.length * rows.length);
        for (const a of answers) {
          const holds = (scope: 'own' | 'team' | 'entity') =>
            hasGrant(who.permissions, a.perm, scope);
          const may =
            holds('entity') ||
            (holds('team') && acting !== undefined && a.team === acting) ||
            (holds('own') && a.owner === who.id);
          if (a.ok !== may) {
            wrong.push(`${role} in ${entityIds.join(' and ')}, ${a.perm}: ${String(a.ok)}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("another team's row under All companies", () => {
  let theirs: Customer;

  beforeEach(async () => {
    theirs = await customer(colleague, teamTwo);
  });

  it('app.merge_customers() merges away no customer whose lead is another team’s', async () => {
    const kept = await customer(everywhere, teamOne);
    const merged = await customer(everywhere, teamOne, { owner: colleague, team: teamTwo });
    expect(await status(everywhere, merge(newId(), kept.account, merged.account))).toBe(
      'held_by_other',
    );
    expect(await accountOfLead(merged.lead)).toBe(merged.account);
    // As it has always answered in the one company.
    expect(await status(everywhere, merge(newId(), kept.account, merged.account), [1])).toBe(
      'held_by_other',
    );
  });

  it('app.merge_customers() merges no customer another team holds, on either side', async () => {
    const own = await customer(everywhere, teamOne);
    expect(await status(everywhere, merge(newId(), own.account, theirs.account))).toBe(
      'held_by_other',
    );
    expect(await status(everywhere, merge(newId(), theirs.account, own.account))).toBe(
      'held_by_other',
    );
  });

  it('app.unmerge_customers() undoes no merge of another team’s customers', async () => {
    const other = await customer(colleague, teamTwo);
    const id = newId();
    expect(await status(gm, merge(id, theirs.account, other.account))).toBe('merged');
    expect(await status(everywhere, undo(id))).toBe('held_by_other');
    expect(await accountOfLead(other.lead)).toBe(theirs.account);
    expect(await status(gm, undo(id))).toBe('undone');
  });

  it('app.merge_leads() closes no lead of another team', async () => {
    const second = await leadOf(theirs.account, colleague, teamTwo);
    expect(await status(everywhere, mergeLeads(theirs.lead, second))).toBe('held_by_other');
    const [row] = await asMigrator(
      (m) => m<{ archived: boolean }[]>`
        select archived_at is not null as archived from opportunities where id = ${second}`,
    );
    expect(row?.archived).toBe(false);
  });

  it('app.customer_held_by() says the colleague holds the customer', async () => {
    const held = sql`select app.customer_held_by(${theirs.account}::uuid, 1::smallint,
                              ${colleague.id}::uuid, ${teamTwo}::uuid) as held`;
    expect(await ask(everywhere, held)).toEqual([{ held: true }]);
    expect(await ask(everywhere, held, [1])).toEqual([{ held: true }]);
  });

  it('app.enquiry_holder() finds the colleague, by the customer and by the number', async () => {
    const holder = (account: string | null, phone: string | null) =>
      ask<{ owner_id: string }>(
        everywhere,
        sql`select owner_id from app.enquiry_holder(1::smallint, ${account}::uuid, ${phone}::text)`,
      );
    expect(await holder(theirs.account, null)).toEqual([{ owner_id: colleague.id }]);
    expect(await holder(null, theirs.phone)).toEqual([{ owner_id: colleague.id }]);
  });

  it('app.lead_phone_status() says a colleague holds the number', async () => {
    const answer = sql`app.lead_phone_status(${theirs.phone}::text, 1::smallint)`;
    expect(await status(everywhere, answer)).toBe('held_by_other');
    expect(await status(everywhere, answer, [1])).toBe('held_by_other');
  });

  it('app.hand_over_customer() moves no customer another team holds', async () => {
    const lead = await leadOf(theirs.account, everywhere, teamOne);
    expect(await status(everywhere, handOver(lead, colleague.id))).toBe('held_by_other');
    expect(await holderOf(theirs.account)).toBe(colleague.id);
    expect(await status(everywhere, handOver(lead, colleague.id), [1])).toBe('held_by_other');
  });
});

describe("another team's row in the one company, for a person who has no team there", () => {
  it('every definer of the customers and the leads refuses it', async () => {
    const theirs = await customer(colleague, teamTwo);
    const second = await leadOf(theirs.account, colleague, teamTwo);
    const keeper = await customer(colleague, teamTwo);
    const handed = await customer(colleague, teamTwo);
    const handedLead = await leadOf(handed.account, teamless, teamOne);
    const own = await customer(teamless, teamOne);
    const ledElsewhere = await customer(teamless, teamOne, { owner: colleague, team: teamTwo });
    const other = await customer(colleague, teamTwo);
    const joined = await customer(colleague, teamTwo);
    const done = newId();
    expect(await status(gm, merge(done, other.account, joined.account))).toBe('merged');

    const refused: Record<string, SQL> = {
      'the number': sql`app.lead_phone_status(${theirs.phone}::text, 1::smallint)`,
      'merge of two leads': mergeLeads(theirs.lead, second),
      'handing the customer over': handOver(handedLead, colleague.id),
      'the undo of a merge': undo(done),
      'merge, the lead theirs': merge(newId(), own.account, ledElsewhere.account),
      'merge, the other side theirs': merge(newId(), own.account, theirs.account),
      'merge, the kept side theirs': merge(newId(), keeper.account, own.account),
    };
    const answers: Record<string, string> = {};
    for (const [what, call] of Object.entries(refused)) {
      answers[what] = await status(teamless, call);
    }
    expect(answers).toEqual(
      Object.fromEntries(Object.keys(refused).map((what) => [what, 'held_by_other'])),
    );
    expect(await holderOf(handed.account)).toBe(colleague.id);
    expect(await accountOfLead(ledElsewhere.lead)).toBe(ledElsewhere.account);

    const [told] = await ask<{ held: boolean | null; by_customer: string; by_phone: string }>(
      teamless,
      sql`select app.customer_held_by(${theirs.account}::uuid, 1::smallint, ${colleague.id}::uuid,
                                      ${teamTwo}::uuid) as held,
                 (select owner_id from app.enquiry_holder(1::smallint, ${theirs.account}::uuid,
                                                          null::text)) as by_customer,
                 (select owner_id from app.enquiry_holder(1::smallint, null::uuid,
                                                          ${theirs.phone}::text)) as by_phone`,
    );
    expect(told).toEqual({ held: true, by_customer: colleague.id, by_phone: colleague.id });
  });

  it('their own rows still merge and undo', async () => {
    const kept = await customer(teamless, teamOne);
    const merged = await customer(teamless, teamOne);
    const id = newId();
    expect(await status(teamless, merge(id, kept.account, merged.account))).toBe('merged');
    expect(await status(teamless, undo(id))).toBe('undone');
  });
});

describe('what the caller may do stays theirs', () => {
  it('merges, undoes and joins their own rows under All companies and in the one company', async () => {
    for (const scope of [undefined, [1]]) {
      const kept = await customer(everywhere, teamOne);
      const merged = await customer(everywhere, teamOne);
      const id = newId();
      expect(await status(everywhere, merge(id, kept.account, merged.account), scope)).toBe(
        'merged',
      );
      expect(await status(everywhere, mergeLeads(kept.lead, merged.lead), scope)).toBe('merged');
      expect(await status(everywhere, undo(id), scope)).toBe('undone');
      expect(
        await status(
          everywhere,
          sql`app.lead_phone_status(${kept.phone}::text, 1::smallint)`,
          scope,
        ),
      ).toBe('clear');
    }
  });

  it("merges their team's rows in the one company, where their team is known", async () => {
    const member = await createTestPrincipal('tele_caller_cc', [1], { teamId: teamOne });
    const kept = await customer(member, teamOne);
    const merged = await customer(member, teamOne);
    const id = newId();
    expect(await status(everywhere, merge(id, kept.account, merged.account))).toBe('held_by_other');
    expect(await status(everywhere, merge(id, kept.account, merged.account), [1])).toBe('merged');
  });

  it('merges any row of the company for a General Manager, who has no team', async () => {
    const kept = await customer(everywhere, teamOne);
    const merged = await customer(colleague, teamTwo);
    expect(await status(gm, merge(newId(), kept.account, merged.account))).toBe('merged');
  });

  it('reads the same rows as before: a policy has always denied what it cannot decide', async () => {
    const own = await customer(everywhere, teamOne);
    const other = await customer(colleague, teamTwo);
    const seen = await asPrincipal(everywhere, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select id from opportunities where id in (${own.lead}::uuid, ${other.lead}::uuid)`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id);
    });
    expect(seen).toEqual([own.lead]);
  });
});
