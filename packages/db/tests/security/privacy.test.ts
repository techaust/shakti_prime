import { newId, ROLE_KEYS, STAFF_ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testGstin,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  whatsappMediaMessage,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * DP1 (docs/runs/phase7/dp1-privacy-rights.md): a company's privacy requests, incidents and
 * grievance contact read with privacy.read for the company, on both pools, and written with
 * privacy.write, which only the Executive role may hold; a request moves only along its machine,
 * changing only its step's columns, and is final once answered or refused; an incident's
 * notifications stand once recorded, its steps are only added to and a closed one is final. An
 * access request's export is read and recorded only by the worker principal's definers
 * (privacy.export.build), and its file is read with privacy.read through its request until it
 * expires. The role × company matrix covers the rows by role and company; this file asks the
 * policies, grants, guards and definers themselves.
 */

const tag = testTag(8).toUpperCase();
/** A number of this run for its price list's price, never part of a name. */
const seed = Number.parseInt(newId().slice(-6), 16);
const account = newId();
const contact = newId();
const otherContact = newId();
const employee = newId();
/** An access request in hand with its export asked for, a grievance received, one answered. */
const access = newId();
const exportFile = newId();
const grievance = newId();
const answered = newId();
const staffAccess = newId();
const staffFile = newId();
const incident = newId();
/** The person's lead, with a quote and an order, whose totals the copy shows and nothing more. */
const lead = newId();
const priceList = newId();
const quote = newId();
const order = newId();
let owner: Principal;

const REQUESTS = [access, grievance, answered, staffAccess];

async function failure(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const code = (cause as { code?: unknown }).code;
    return {
      ...(typeof code === 'string' ? { code } : {}),
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }
  throw new Error('expected the statement to fail');
}

interface Seen {
  requests: number;
  incidents: number;
  contacts: number;
}

async function seen(principal: Principal, reader: boolean): Promise<Seen> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(sql`
        select (select count(*)::int from privacy_requests
                 where id in (${access}, ${grievance}, ${answered}, ${staffAccess})) as requests,
               (select count(*)::int from privacy_incidents where id = ${incident}) as incidents,
               (select count(*)::int from privacy_contacts where entity_id = 4) as contacts
      `)) as unknown as Seen[];
      return rows[0] ?? { requests: -1, incidents: -1, contacts: -1 };
    },
    { readOnly: true, reader },
  );
}

function holds(principal: Principal, key: string): boolean {
  return principal.permissions.some(
    (g) => g.key === key && (g.scope === 'entity' || g.scope === 'all'),
  );
}

const worker = (entityIds: number[] = [1]) => principalFor('system:workers', entityIds);

beforeAll(async () => {
  owner = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, gstin, created_by) values
        (${account}, 'farm', ${`Privacy customer ${tag}`}, ${testGstin('08').gstin}, ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by) values
        (${newId()}, ${account}, 1, ${owner.id})`;
      await tx`insert into contacts (id, name, email, created_by) values
        (${contact}, ${`Privacy person ${tag}`}, ${`privacy-${tag.toLowerCase()}@shakti.test`}, ${owner.id}),
        (${otherContact}, ${`Privacy other ${tag}`}, null, ${owner.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by) values
        (${account}, ${contact}, 'owner', ${owner.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by) values
        (${newId()}, ${contact}, ${`+91${testPhone()}`}, true, ${owner.id})`;
      await tx`insert into employees (id, entity_id, name, phone, joined_on, created_by) values
        (${employee}, 1, ${`Privacy staff ${tag}`}, ${`+91${testPhone()}`}, '2025-04-01', ${owner.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
        values (${access}, 1, 'access', 'contact', ${contact}, 'Asked for a copy of their records',
                '2026-11-20', '2026-12-20', 'in_progress', ${owner.id}, now(), ${exportFile}, ${owner.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, employee_id, details,
                 received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
        values (${staffAccess}, 1, 'access', 'employee', ${employee}, 'Asked for their staff records',
                '2026-11-20', '2026-12-20', 'in_progress', ${owner.id}, now(), ${staffFile}, ${owner.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, created_by)
        values (${grievance}, 1, 'grievance', 'contact', ${contact}, 'Unhappy with the calls',
                '2026-11-21', '2026-12-21', 'received', ${owner.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, answer, closed_at, created_by)
        values (${answered}, 1, 'consent_withdrawal', 'contact', ${contact}, 'No more calls',
                '2026-11-19', '2026-12-19', 'answered', ${owner.id}, 'Calls stopped', now(), ${owner.id})`;
      await tx`insert into privacy_incidents (id, entity_id, detected_at, nature, records_affected,
                 board_due_at, people_due_at, created_by)
        values (${incident}, 1, now() - interval '1 hour', 'A list was sent to the wrong person', 3,
                now() + interval '71 hours', now() + interval '71 hours', ${owner.id})`;
      await tx`insert into privacy_contacts (entity_id, name, email, phone, created_by)
        values (4, 'Grievance officer', 'grievance@shakti.test', '+919800000004', ${owner.id})
        on conflict (entity_id) do nothing`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
        values (${lead}, 1, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${owner.id})`;
      // An archived price list of this run's own, which only the quote and the order name.
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, 1, ${100000 + (seed % 800000)},
                '2090-01-01', now())`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, 1, ${`PV${tag}/Q/2098-99/0001`}, '2098-99', ${lead}, ${account},
                ${tierId('dealer')}, ${priceList}, 'none', '08', 'intra', now() + interval '15 days',
                1000, 90, 90, 0, 180, 0, 1180, ${owner.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 tier_id, price_list_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, created_by)
        values (${order}, 1, ${`PV${tag}/SO/2098-99/0001`}, '2098-99', ${quote}, ${lead}, ${account},
                ${tierId('dealer')}, ${priceList}, '08', 'intra', 1000, 90, 90, 0, 180, 0, 1180,
                ${owner.id})`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The guard fires on update only, so the rows are deleted with it in place (DP1's R4).
      await tx`delete from privacy_requests where contact_id in (${contact}, ${otherContact}) or employee_id = ${employee}`;
      await tx`delete from privacy_incidents where id = ${incident}`;
      await tx`delete from files where id in (${exportFile}, ${staffFile})`;
      await tx`delete from privacy_contacts where entity_id = 4 and email = 'grievance@shakti.test'`;
    }),
  );
});

describe('privacy requests, incidents and contacts, read', () => {
  it('return no row without a request context', async () => {
    const [row] = await withoutContext<Seen>(sql`
      select (select count(*)::int from privacy_requests) as requests,
             (select count(*)::int from privacy_incidents) as incidents,
             (select count(*)::int from privacy_contacts) as contacts`);
    expect(row).toEqual({ requests: 0, incidents: 0, contacts: 0 });
  });

  it.each(STAFF_ROLE_KEYS)(
    '%s reads them only with privacy.read, on both pools',
    async (roleKey) => {
      const principal = principalFor(roleKey, [1, 4]);
      const n = holds(principal, 'privacy.read') ? 1 : 0;
      const expected = { requests: REQUESTS.length * n, incidents: n, contacts: n };
      expect(await seen(principal, false)).toEqual(expected);
      expect(await seen(principal, true)).toEqual(expected);
    },
  );

  it('only the Executive and the General Manager hold privacy.read; only the Executive privacy.write', () => {
    const readers = STAFF_ROLE_KEYS.filter((r) => holds(principalFor(r, [1]), 'privacy.read'));
    const writers = STAFF_ROLE_KEYS.filter((r) => holds(principalFor(r, [1]), 'privacy.write'));
    expect(readers.sort()).toEqual(['executive', 'general_manager']);
    expect(writers).toEqual(['executive']);
  });

  it('reads nothing of a company the request does not act for', async () => {
    expect(await seen(principalFor('executive', [2, 3]), false)).toEqual({
      requests: 0,
      incidents: 0,
      contacts: 0,
    });
  });

  it('no agent reads any of them', async () => {
    for (const agent of ROLE_KEYS.filter((r) => r.startsWith('agent:'))) {
      const got = await seen(principalFor(agent, [1, 2, 3, 4]), true);
      expect({ agent, ...got }).toEqual({ agent, requests: 0, incidents: 0, contacts: 0 });
    }
  });
});

describe('the permissions', () => {
  it('privacy.write may be held by the Executive role alone, privacy.export.build by the platform alone', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select app.role_may_hold('executive', 'privacy.write') as exec,
             app.role_may_hold('general_manager', 'privacy.write') as gm,
             app.role_may_hold('general_manager', 'privacy.read') as gmRead,
             app.role_may_hold('executive', 'privacy.export.build') as execBuild,
             app.role_may_hold('system:workers', 'privacy.export.build') as workers,
             'privacy.export.build' = any (app.platform_only_permissions()) as platform`);
    expect(row).toEqual({
      exec: true,
      gm: false,
      gmread: true,
      execbuild: false,
      workers: true,
      platform: true,
    });
  });
});

describe('privacy requests, written', () => {
  it('app_user selects, inserts and updates step columns only; the export and erasure only by definers', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_table_privilege('app_user', 'privacy_requests', 'INSERT') as i,
             has_table_privilege('app_user', 'privacy_requests', 'UPDATE') as u,
             has_table_privilege('app_user', 'privacy_requests', 'DELETE') as d,
             has_column_privilege('app_user', 'privacy_requests', 'state', 'UPDATE') as state,
             has_column_privilege('app_user', 'privacy_requests', 'details', 'UPDATE') as details,
             has_column_privilege('app_user', 'privacy_requests', 'due_on', 'UPDATE') as due,
             has_column_privilege('app_user', 'privacy_requests', 'export_file_id', 'UPDATE') as file,
             has_column_privilege('app_user', 'privacy_requests', 'erased_at', 'UPDATE') as erased,
             has_table_privilege('app_reader', 'privacy_requests', 'SELECT') as rs,
             has_table_privilege('app_reader', 'privacy_requests', 'INSERT, UPDATE, DELETE') as rw,
             has_table_privilege('readonly_reporter', 'privacy_requests', 'SELECT') as reporter,
             has_table_privilege('app_user', 'privacy_incidents', 'DELETE') as incidentDelete,
             has_column_privilege('app_user', 'privacy_incidents', 'nature', 'UPDATE') as nature,
             has_column_privilege('app_user', 'privacy_incidents', 'board_due_at', 'UPDATE') as boardDue,
             has_table_privilege('readonly_reporter', 'privacy_incidents', 'SELECT') as reporterIncidents
    `);
    expect(row).toEqual({
      i: true,
      u: false,
      d: false,
      state: true,
      details: false,
      due: false,
      file: false,
      erased: false,
      rs: true,
      rw: false,
      reporter: false,
      incidentdelete: false,
      nature: false,
      boarddue: false,
      reporterincidents: false,
    });
  });

  it('a request is logged only with privacy.write for its company, as the caller, as received', async () => {
    const insert = (who: Principal, entityId: number, createdBy: string, state = 'received') =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id,
                         details, received_on, due_on, state, created_by)
          values (${newId()}, ${entityId}, 'grievance', 'contact', ${otherContact}, 'Asked twice',
                  '2026-11-22', '2026-12-22', ${state}, ${createdBy})`),
      );
    const gm = await createTestPrincipal('general_manager', [1]);
    expect((await failure(insert(gm, 1, gm.id))).code).toBe('42501');
    const exec = await createTestPrincipal('executive', [1, 2]);
    expect((await failure(insert(exec, 1, owner.id))).code).toBe('42501');
    expect((await failure(insert(principalFor('executive', [1]), 2, owner.id))).code).toBe('42501');
    expect((await failure(insert(exec, 1, exec.id, 'answered'))).code).toBe('42501');
    await insert(exec, 1, exec.id);
  });

  it('moves only along the machine, changing only its step’s columns, and is final once answered', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const write = (id: string, changes: SQL) =>
      asPrincipal(exec, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`update privacy_requests set ${changes}, updated_by = ${exec.id} where id = ${id} returning id`,
        )) as unknown as unknown[];
        return rows.length;
      });
    // Straight from received to answered is not a step of the machine.
    const skip = await failure(
      write(
        grievance,
        sql`state = 'answered', answer = 'Done', closed_at = now(), handled_by = ${exec.id}`,
      ),
    );
    expect(skip.code).toBe('23514');
    expect(skip.message).toMatch(/cannot go from received to answered/);
    // An answered request is final.
    expect(
      (await failure(write(answered, sql`state = 'refused', refused_reason = 'No'`))).message,
    ).toMatch(/is answered/);
    // A step changes only its own columns: an answer cannot ride along with taking it in hand.
    const extra = await failure(
      write(grievance, sql`state = 'in_progress', handled_by = ${exec.id}, answer = 'Early'`),
    );
    expect(extra.message).toMatch(/changes only its own columns/);
    // The export's own columns are the definers': no grant for a person.
    expect((await failure(write(access, sql`export_file_id = ${exportFile}`))).code).toBe('42501');
    // A General Manager may not move a request at all.
    const gm = await createTestPrincipal('general_manager', [1]);
    const gmMove = await asPrincipal(gm, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`update privacy_requests set state = 'in_progress', handled_by = ${gm.id}, updated_by = ${gm.id}
             where id = ${grievance} returning id`,
      )) as unknown as unknown[];
      return rows.length;
    });
    expect(gmMove).toBe(0);
  });
});

describe('privacy incidents, written', () => {
  it('stand once told, only add steps, and are final once closed', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const write = (changes: SQL) =>
      asPrincipal(exec, async ({ tx }) => {
        await tx.execute(
          sql`update privacy_incidents set ${changes}, updated_by = ${exec.id} where id = ${incident}`,
        );
      });
    await write(
      sql`board_notified_at = now(), steps_json = '[{"at":"x","by":"y","note":"Told the Board"}]'::jsonb`,
    );
    expect(
      (await failure(write(sql`board_notified_at = now() + interval '1 minute'`))).message,
    ).toMatch(/stands once recorded/);
    expect((await failure(write(sql`steps_json = '[]'::jsonb`))).message).toMatch(/only added to/);
    expect(
      (await failure(write(sql`steps_json = '[{"at":"x","by":"y","note":"Changed"}]'::jsonb`)))
        .message,
    ).toMatch(/only added to/);
    await write(
      sql`steps_json = steps_json || '[{"at":"x","by":"y","note":"Closed"}]'::jsonb, closed_at = now()`,
    );
    expect((await failure(write(sql`people_notified_at = now()`))).message).toMatch(/is closed/);
  });

  // fu-phone-empty: the lost phone an incident is about.
  it('hold a phone of a person of their company only, and its word that it is empty from the phone alone', async () => {
    const exec = await createTestPrincipal('executive', [1, 2]);
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const phone = await createTestMobileDevice(person.id);
    const made: string[] = [];
    const insert = (entityId: number, device: string) =>
      asPrincipal(exec, async ({ tx }) => {
        const id = newId();
        await tx.execute(sql`
          insert into privacy_incidents (id, entity_id, detected_at, nature, records_affected,
              board_due_at, people_due_at, created_by, mobile_device_id, phone_emptied_at)
            values (${id}, ${entityId}, now(), 'A phone was lost', 0, now(), now(), ${exec.id},
                    ${device}, now())`);
        made.push(id);
        return id;
      });
    expect((await failure(insert(2, phone))).message).toMatch(/works in another company/);
    expect((await failure(insert(1, newId()))).message).toMatch(/works in another company/);
    const id = await insert(1, phone);
    const at = () =>
      asMigrator(async (m) => {
        const [row] = await m<{ at: Date | null }[]>`
          select phone_emptied_at as at from privacy_incidents where id = ${id}`;
        return row?.at ?? null;
      });
    // What the insert claimed is dropped, and nobody writes it after.
    expect(await at()).toBeNull();
    for (const changes of [sql`phone_emptied_at = now()`, sql`mobile_device_id = null`]) {
      expect(
        (
          await failure(
            asPrincipal(exec, ({ tx }) =>
              tx.execute(sql`update privacy_incidents set ${changes} where id = ${id}`),
            ),
          )
        ).message,
      ).toMatch(/permission denied/);
    }
    // One open incident a phone and company.
    expect((await failure(insert(1, phone))).message).toMatch(/privacy_incidents_open_phone_idx/);
    // Closed, it is final, but for the phone's own word, once.
    const write = (changes: string) =>
      asMigrator((m) => m.unsafe(`update privacy_incidents set ${changes} where id = '${id}'`));
    await write('closed_at = now()');
    expect((await failure(write(`nature = 'Changed'`))).message).toMatch(/is closed/);
    expect((await failure(write(`phone_emptied_at = now(), nature = 'Changed'`))).message).toMatch(
      /is closed/,
    );
    await write('phone_emptied_at = now()');
    expect(await at()).not.toBeNull();
    expect((await failure(write('phone_emptied_at = null'))).message).toMatch(/is closed/);
    await asMigrator((m) => m`delete from privacy_incidents where id in ${m(made)}`);
  });
});

describe('the export of an access request', () => {
  const records = (who: Principal, request: string, file: string) =>
    asPrincipal(who, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select app.privacy_export_records(1::smallint, ${request}::uuid, ${file}::uuid) as r`,
      )) as unknown as { r: Record<string, unknown[]> | null }[];
      return rows[0]?.r ?? null;
    });

  it('is read only by the worker principal, for a company in its request', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    expect((await failure(records(exec, access, exportFile))).code).toBe('42501');
    expect((await failure(records(worker([2]), access, exportFile))).code).toBe('42501');
  });

  it('answers nothing for a request that is not an access request in hand, or another file', async () => {
    expect(await records(worker(), grievance, exportFile)).toBeNull();
    expect(await records(worker(), access, newId())).toBeNull();
  });

  it('answers the person’s records, and never a cost, a bank detail or a cost model', async () => {
    const got = await records(worker(), access, exportFile);
    expect(got?.people).toHaveLength(1);
    expect(got?.phones).toHaveLength(1);
    expect(got?.customers).toHaveLength(1);
    // The quote and the order are in it, so the check below reads them too.
    expect(got?.quotes).toEqual([expect.objectContaining({ number: `PV${tag}/Q/2098-99/0001` })]);
    expect(got?.orders).toEqual([expect.objectContaining({ number: `PV${tag}/SO/2098-99/0001` })]);
    expect(Object.keys(got?.quotes?.[0] ?? {}).sort()).toEqual([
      'createdAt',
      'number',
      'state',
      'total',
      'validUntil',
    ]);
    expect(Object.keys(got?.orders?.[0] ?? {}).sort()).toEqual([
      'createdAt',
      'number',
      'state',
      'total',
    ]);
    const text = JSON.stringify(got);
    for (const word of ['cost', 'margin', 'rate', 'bank', 'ifsc']) {
      expect(text.toLowerCase()).not.toContain(`"${word}`);
    }
  });

  it('holds, for each of two people of one customer, nothing of the other', async () => {
    const channel = await whatsappChannel(1);
    // Person A of a customer with a lead, and person B of the same customer, each with a chat.
    const a = await whatsappCustomer(1);
    const e164 = `+91${testPhone()}`;
    const b = { ...a, contactId: newId(), phoneId: newId(), e164, waId: e164.slice(1) };
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update contacts set name = ${`Person A ${tag}`}, email = ${`a-${tag.toLowerCase()}@shakti.test`}
                  where id = ${a.contactId}`;
        await tx`insert into contacts (id, name, email, created_by)
          values (${b.contactId}, ${`Person B ${tag}`}, ${`b-${tag.toLowerCase()}@shakti.test`}, ${owner.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${a.accountId}, ${b.contactId}, 'family', ${owner.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
          values (${b.phoneId}, ${b.contactId}, ${b.e164}, true, true, ${owner.id})`;
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${newId()}, 1, ${a.accountId}, 'note', ${owner.id}, ${`Customer note ${tag}`})`;
      }),
    );
    await whatsappMediaMessage(channel, a, { at: new Date(), caption: `A private ${tag}` });
    await whatsappMediaMessage(channel, b, { at: new Date(), caption: `B private ${tag}` });
    const copy = async (subject: { contact?: string; lead?: string }) => {
      const id = newId();
      const file = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, opportunity_id,
                   details, received_on, due_on, state, handled_by, export_requested_at,
                   export_requested_file_id, created_by)
          values (${id}, 1, 'access', ${subject.lead ? 'lead' : 'contact'}, ${subject.contact ?? null},
                  ${subject.lead ?? null}, 'Asked for a copy', '2026-11-20', '2026-12-20', 'in_progress',
                  ${owner.id}, now(), ${file}, ${owner.id})`,
      );
      return JSON.stringify(await records(worker(), id, file));
    };
    const ofA = await copy({ contact: a.contactId });
    const ofB = await copy({ contact: b.contactId });
    const ofLead = await copy({ lead: a.opportunityId });
    expect(ofA).toContain(`A private ${tag}`);
    expect(ofB).toContain(`B private ${tag}`);
    for (const [text, other] of [
      [ofA, 'B'],
      [ofB, 'A'],
    ] as const) {
      expect(text).not.toContain(`${other} private ${tag}`);
      expect(text).not.toContain(`Person ${other} ${tag}`);
      expect(text).not.toContain(`${other.toLowerCase()}-${tag.toLowerCase()}@`);
      // The customer's own records are of both people, so neither copy holds them.
      expect(text).not.toContain(`Customer note ${tag}`);
    }
    // The lead's copy names neither person, nor either's chat.
    for (const word of ['A', 'B']) {
      expect(ofLead).not.toContain(`${word} private ${tag}`);
      expect(ofLead).not.toContain(`Person ${word} ${tag}`);
    }
    await asMigrator(
      (m) => m`delete from privacy_requests where contact_id in (${a.contactId}, ${b.contactId})
                 or opportunity_id = ${a.opportunityId}`,
    );
  });

  it('answers a staff member’s record and leave', async () => {
    const got = await records(worker(), staffAccess, staffFile);
    expect(Object.keys(got ?? {}).sort()).toEqual([
      'attendance',
      'employee',
      'expenses',
      'feedback',
      'incentives',
      'leave',
    ]);
    expect(got?.employee).toHaveLength(1);
  });

  it('is recorded only by the worker, on a ready export of its own key, and opened with privacy.read until it expires', async () => {
    const attach = (who: Principal, file: string) =>
      asPrincipal(who, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select app.attach_privacy_export(1::smallint, ${access}::uuid, ${file}::uuid,
                now() + interval '7 days', '{"people":1}'::jsonb) as ok`,
        )) as unknown as { ok: boolean }[];
        return rows[0]?.ok;
      });
    const exec = await createTestPrincipal('executive', [1]);
    expect((await failure(attach(exec, exportFile))).code).toBe('42501');
    // No file yet: refused.
    expect((await failure(attach(worker(), exportFile))).code).toBe('23514');
    const workers = await createTestPrincipal('system:workers', [1]);
    await asPrincipal(workers, ({ tx }) =>
      tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${exportFile}, 1, 'privacy_export', 'local', ${`1/privacy_export/${exportFile}.zip`},
                'records.zip', 'application/zip', 10, ${'a'.repeat(64)}, 'ready', ${workers.id})`),
    );
    const opened = async (who: Principal) =>
      asPrincipal(who, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select count(*)::int as n from files where id = ${exportFile}`,
        )) as unknown as { n: number }[];
        return rows[0]?.n;
      });
    // Recorded but not yet attached: no person opens it.
    expect(await opened(exec)).toBe(0);
    expect(await attach(workers, exportFile)).toBe(true);
    expect(await opened(exec)).toBe(1);
    expect(await opened(principalFor('general_manager', [1]))).toBe(1);
    expect(await opened(principalFor('tele_caller_lc', [1]))).toBe(0);
    expect(await opened(principalFor('executive', [2]))).toBe(0);
    // Another file the request did not ask for is not attached.
    const stray = newId();
    await asPrincipal(workers, ({ tx }) =>
      tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${stray}, 1, 'privacy_export', 'local', ${`1/privacy_export/${stray}.zip`},
                'records.zip', 'application/zip', 10, ${'b'.repeat(64)}, 'ready', ${workers.id})`),
    );
    expect(await attach(workers, stray)).toBe(false);
    // Once expired, no person opens it.
    await asMigrator(
      (m) =>
        m`update privacy_requests set export_expires_at = now() - interval '1 minute' where id = ${access}`,
    );
    expect(await opened(exec)).toBe(0);
    await asMigrator((m) => m`delete from files where id = ${stray}`);
  });
});

describe('the erasure', () => {
  it('runs only with privacy.write for the request’s company, and only on an erasure request in hand', async () => {
    const erase = (who: Principal, entityId: number, id: string) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select app.erase_privacy_subject(${entityId}::smallint, ${id}::uuid)`),
      );
    const gm = await createTestPrincipal('general_manager', [1]);
    expect((await failure(erase(gm, 1, grievance))).code).toBe('42501');
    expect((await failure(erase(worker(), 1, grievance))).code).toBe('42501');
    const exec = await createTestPrincipal('executive', [1]);
    expect((await failure(erase(exec, 2, grievance))).code).toBe('42501');
    const refused = await failure(erase(exec, 1, grievance));
    expect(refused.code).toBe('23514');
    expect(refused.message).toMatch(/cannot be erased now/);
    const [row] = await withoutContext<{ granted: boolean }>(sql`
      select has_function_privilege('readonly_reporter', 'app.erase_privacy_subject(smallint, uuid)', 'EXECUTE') as granted`);
    expect(row?.granted).toBe(false);
  });
});

describe('the files an erasure deleted', () => {
  it('are listed and cleared only by the worker, for a company in its request', async () => {
    const pending = (who: Principal, entityId: number) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select * from app.pending_erased_files(${entityId}::smallint, 10, null)`),
      );
    const gone = (who: Principal, entityId: number) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(
          sql`select app.erased_files_gone(${entityId}::smallint, ${`{${newId()}}`}::uuid[])`,
        ),
      );
    const exec = await createTestPrincipal('executive', [1]);
    for (const call of [pending, gone]) {
      expect((await failure(call(exec, 1))).code).toBe('42501');
      expect((await failure(call(worker([2]), 1))).code).toBe('42501');
    }
    expect(
      (
        await failure(
          asPrincipal(exec, ({ tx }) => tx.execute(sql`select app.erased_file_entities()`)),
        )
      ).code,
    ).toBe('42501');
    await pending(worker([1]), 1);
    const [row] = await withoutContext<{ reporter: boolean; reader: boolean }>(sql`
      select has_function_privilege('readonly_reporter', 'app.erased_files_gone(smallint, uuid[])', 'EXECUTE') as reporter,
             has_function_privilege('app_reader', 'app.erased_files_gone(smallint, uuid[])', 'EXECUTE') as reader`);
    expect(row).toEqual({ reporter: false, reader: false });
  });
});

describe('the published grievance contacts', () => {
  it('are answered with no principal, the published columns only, and the table stays closed', async () => {
    const got = await withoutContext(
      sql`select * from app.published_grievance_contacts() where entity_id = 4`,
    );
    expect(got.length).toBe(1);
    expect(Object.keys(got[0] ?? {}).sort()).toEqual([
      'brand_name',
      'email',
      'entity_id',
      'name',
      'phone',
    ]);
    // The table itself answers nothing without a request context.
    expect(await withoutContext(sql`select * from privacy_contacts`)).toEqual([]);
    const [granted] = await withoutContext<{ reader: boolean; reporter: boolean }>(sql`
      select has_function_privilege('app_reader', 'app.published_grievance_contacts()', 'EXECUTE') as reader,
             has_function_privilege('readonly_reporter', 'app.published_grievance_contacts()', 'EXECUTE') as reporter`);
    expect(granted).toEqual({ reader: true, reporter: false });
  });
});
