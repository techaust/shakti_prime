import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  stageId,
  testPhone,
  testTag,
  tierId,
  withoutContext,
} from '../../src/testing/index';

/**
 * What an erasure asks about and what of it waits for an order (docs/runs/phase7/fu-erase-own.md):
 * the rows are written by the three definers alone, each of which refuses who may not run it and
 * answers nothing it was not asked in its own company; and the request cannot be closed, nor its
 * record rewritten, while something waits.
 */

afterAll(closeDb);

const tag = testTag(8);
const account = newId();
const asker = newId();
const other = newId();
const site = newId();
const lead = newId();
const quote = newId();
const order = newId();
const priceList = newId();
const note = newId();
const noteElsewhere = newId();
const erasure = newId();
const access = newId();
let exec: Principal;
/** The callers that may not run any of them, by why. */
let refused: [string, Principal][];

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1]);
  refused = [
    ['the General Manager', await createTestPrincipal('general_manager', [1])],
    ['a tele-caller', await createTestPrincipal('tele_caller_cc', [1])],
    ['the Executive of another company', await createTestPrincipal('executive', [2])],
    ['the workers', await createTestPrincipal('system:workers', [1])],
  ];
  const o = exec.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${`Farm ${tag}`}, ${o})`;
      for (const e of [1, 2])
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${account}, ${e}, ${o})`;
      for (const [id, name] of [
        [asker, `Asker ${tag}`],
        [other, `Other ${tag}`],
      ] as const) {
        await tx`insert into contacts (id, name, created_by) values (${id}, ${name}, ${o})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${id}, ${`+91${testPhone()}`}, true, ${o})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by, created_at)
          values (${account}, ${id}, 'family', ${o},
                  now() - case when ${id === other} then interval '1 day' else interval '0' end)`;
      }
      // The site and the enquiry saved in one step with the asker, and the order made from them.
      await tx`insert into customer_sites (id, account_id, type, address, created_by)
        values (${site}, ${account}, 'rooftop', ${`${tag} road`}, ${o})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
        values (${lead}, 1, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${o})`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, 1, ${300000 + (Date.now() % 700000)}, '2090-01-01', now())`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, 1, ${`PIQ/${quote}`}, '2098-99', ${lead}, ${account}, ${tierId('dealer')},
                ${priceList}, 'none', '08', 'intra', now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${o})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${order}, 1, ${`PIO/${order}`}, '2098-99', ${quote}, ${lead}, ${account}, ${site}, ${tierId('dealer')},
                ${priceList}, '08', 'intra', 'confirmed', now(), ${o}, 0, 0, 0, 0, 0, 0, 0, ${o})`;
      for (const [id, e] of [
        [note, 1],
        [noteElsewhere, 2],
      ] as const)
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${id}, ${e}, ${account}, 'note', ${o}, 'Gate is on the left')`;
      for (const [id, kind] of [
        [erasure, 'erasure'],
        [access, 'access'],
      ] as const)
        await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                   received_on, due_on, state, handled_by, created_by)
          values (${id}, 1, ${kind}, 'contact', ${asker}, 'Asked by letter', '2098-01-01', '2098-01-31',
                  'in_progress', ${o}, ${o})`;
    }),
  );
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
    const cause = (error as { cause?: unknown }).cause ?? error;
    const e = cause as { code?: string; constraint_name?: string; message: string };
    return { code: e.code, constraint: e.constraint_name, message: e.message };
  }
  throw new Error('it was not refused');
}

const as = (who: Principal, query: SQL) =>
  asPrincipal(who, async ({ tx }) => [...(await tx.execute(query))] as Record<string, unknown>[]);

const items = (id: string, entity = 1) =>
  sql`select * from app.privacy_erasure_items(${entity}::smallint, ${id}::uuid)`;
const choice = (id: string, kind: string, record: string, chosen = 'keep', entity = 1) =>
  sql`select c.others_left as left from app.choose_privacy_items(
        ${entity}::smallint, ${id}::uuid, ${kind}, array[${record}::uuid], ${chosen}) c`;
const copyChats = (id: string, entity = 1) =>
  sql`select * from app.privacy_copy_chats(${entity}::smallint, ${id}::uuid)`;
const chooseChat = (id: string, thread: string, chosen = 'theirs', entity = 1) =>
  sql`select * from app.choose_privacy_copy_chat(${entity}::smallint, ${id}::uuid, ${thread}::uuid, ${chosen})`;
const eraseAll = (id: string, entity = 1) =>
  sql`select app.erase_privacy_subject(${entity}::smallint, ${id}::uuid) as answer`;

const waits = (on = account) => sql`select app.customer_erasure_waits(${on}::uuid) as waits`;

describe('the definers', () => {
  it('refuse who may not run them, and a company outside the request', async () => {
    for (const query of [
      items(erasure),
      choice(erasure, 'note', note),
      eraseAll(erasure),
      copyChats(access),
      chooseChat(access, newId()),
    ]) {
      for (const [who, principal] of refused) {
        expect((await failure(as(principal, query))).code, who).toBe('42501');
      }
      expect((await failure(withoutContext(query))).code, 'no context').toBe('42501');
    }
    for (const query of [
      items(erasure, 2),
      choice(erasure, 'note', note, 'keep', 2),
      eraseAll(erasure, 2),
      copyChats(access, 2),
      chooseChat(access, newId(), 'theirs', 2),
    ]) {
      expect((await failure(as(exec, query))).code).toBe('42501');
    }
  });

  it('are run by app_user alone, and what they are made of by no one', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; role: string }[]>`
        select p.proname || '' as name, r.rolname || '' as role
          from pg_catalog.pg_proc p cross join pg_catalog.pg_roles r
         where p.pronamespace = 'app'::regnamespace
           and p.proname in ('privacy_people_on', 'privacy_whose', 'privacy_words_name', 'privacy_telling',
                             'privacy_shared_records', 'privacy_open_orders', 'privacy_asked_kinds',
                             'privacy_waiting', 'erasing_a_person', 'privacy_erasure_items', 'choose_privacy_items',
                             'privacy_whose_number', 'privacy_call_holds', 'privacy_customer_audit',
                             'privacy_name_by_who_stays',
                             'erase_privacy_subject', 'erase_privacy_projects', 'erase_privacy_finance',
                             'privacy_words_apart', 'privacy_name_pattern', 'privacy_whose_then',
                             'privacy_ids', 'privacy_item_said', 'privacy_case_reach',
                             'privacy_changed_since', 'privacy_can_finish', 'notice_erasures_ready',
                             'customer_erasure_waits', 'privacy_several_people',
                             'privacy_unmatched_chats', 'privacy_copy_chats_on', 'privacy_copy_chats',
                             'choose_privacy_copy_chat', 'privacy_number_of', 'privacy_lead_has_several')
           and r.rolname in ('app_user', 'app_reader', 'readonly_reporter', 'outbox_publisher')
           and has_function_privilege(r.rolname, p.oid, 'execute')
         order by 1, 2`,
    );
    expect(rows.map((r) => `${r.name} ${r.role}`)).toEqual([
      'choose_privacy_copy_chat app_user',
      'choose_privacy_items app_user',
      'customer_erasure_waits app_reader',
      'customer_erasure_waits app_user',
      'erase_privacy_subject app_user',
      'notice_erasures_ready app_user',
      'privacy_copy_chats app_reader',
      'privacy_copy_chats app_user',
      'privacy_erasure_items app_reader',
      'privacy_erasure_items app_user',
      'privacy_lead_has_several app_reader',
      'privacy_lead_has_several app_user',
    ]);
  });

  it('of a copy answer only for a person who asks to see their records', async () => {
    expect(await as(exec, copyChats(erasure))).toEqual([]);
    expect(await as(exec, copyChats(newId()))).toEqual([]);
    expect(await failure(as(exec, chooseChat(erasure, newId())))).toMatchObject({
      constraint: 'privacy_request_transition_not_allowed',
    });
    expect(await failure(as(exec, chooseChat(access, newId())))).toMatchObject({
      constraint: 'privacy_item_not_asked',
    });
    // An erasure's words for a choice are not a copy's.
    expect((await failure(as(exec, chooseChat(access, newId(), 'erase')))).code).toBe('23514');
  });

  it('answer only for an erasure in hand, and take only what it asks about', async () => {
    expect(await as(exec, items(access))).toEqual([]);
    expect(await as(exec, items(newId()))).toEqual([]);
    const told = await as(exec, items(erasure));
    expect(
      told.filter((i) => i.whose === 'unclear').map((i) => [i.kind, i.record_id, i.choice]),
    ).toEqual([
      ['note', note, null],
      ['note', noteElsewhere, null],
    ]);
    // Beside them what goes unasked, the asker, the other person and the order under way.
    expect(
      told.flatMap((i) => (i.kind === 'person' ? [[i.record_id, i.whose]] : [])).sort(),
    ).toEqual(
      [
        [asker, 'asker'],
        [other, 'other'],
      ].sort(),
    );
    expect(told.filter((i) => i.kind === 'order')).toMatchObject([
      { record_id: order, whose: 'asker', order_id: order },
    ]);
    expect(new Set(told.map((i) => i.version)).size).toBe(1);
    expect((await failure(as(exec, choice(newId(), 'note', note)))).code).toBe('P0002');
    expect(await failure(as(exec, choice(access, 'note', note)))).toMatchObject({
      constraint: 'privacy_request_transition_not_allowed',
    });
    for (const [kind, record] of [
      ['task', note],
      ['lead', lead],
      ['order', order],
      ['note', newId()],
    ] as const) {
      expect(await failure(as(exec, choice(erasure, kind, record))), kind).toMatchObject({
        constraint: 'privacy_item_not_asked',
      });
    }
    expect((await failure(as(exec, choice(erasure, 'note', note, 'perhaps')))).code).toBe('23514');
    // One of a company the caller does not act for.
    expect(await failure(as(exec, choice(erasure, 'note', noteElsewhere)))).toMatchObject({
      constraint: 'privacy_item_elsewhere',
    });
    // Several at once are all of one kind and all asked about, or none is chosen.
    for (const several of [sql`array[${note}::uuid, ${newId()}::uuid]`, sql`'{}'::uuid[]`]) {
      expect(
        await failure(
          as(
            exec,
            sql`select * from app.choose_privacy_items(1::smallint, ${erasure}::uuid, 'note', ${several}, 'keep')`,
          ),
        ),
      ).toMatchObject({ constraint: 'privacy_item_not_asked' });
    }
    expect((await failure(as(exec, eraseAll(erasure)))).code).toBe('23514');
  });
});

describe('the rows', () => {
  it('are written by no one but them, and read with privacy.read in their company', async () => {
    expect(await as(exec, choice(erasure, 'note', note))).toEqual([{ left: 1 }]);
    const read = sql`select record_id, choice from privacy_request_items where request_id = ${erasure}::uuid`;
    expect(await as(exec, read)).toEqual([{ record_id: note, choice: 'keep' }]);
    for (const query of [
      sql`insert into privacy_request_items (id, entity_id, request_id, kind, record_id, choice, created_by)
          values (${newId()}::uuid, 1, ${erasure}::uuid, 'note', ${newId()}::uuid, 'erase', ${exec.id}::uuid)`,
      sql`update privacy_request_items set choice = 'erase' where request_id = ${erasure}::uuid`,
      sql`delete from privacy_request_items where request_id = ${erasure}::uuid`,
    ]) {
      expect((await failure(as(exec, query))).code).toBe('42501');
    }
    const [, caller] = refused[1] ?? [];
    const [, elsewhere] = refused[2] ?? [];
    if (caller === undefined || elsewhere === undefined) throw new Error('no callers');
    expect(await as(caller, read)).toEqual([]);
    expect(await as(elsewhere, read)).toEqual([]);
    expect(await withoutContext(read).catch(() => [])).toEqual([]);
  });
});

describe('a request something of waits for an order', () => {
  it('is erased once every record has a choice, and then stays open, its record as it was written', async () => {
    expect(await failure(as(exec, eraseAll(erasure)))).toMatchObject({
      constraint: 'privacy_erasure_choices_missing',
    });
    const both = await createTestPrincipal('executive', [1, 2]);
    // Whoever opens the customer, in any company of its own, is told that it waits, and no one else.
    const readers = refused.filter(([who]) => who !== 'the workers').map(([, p]) => p);
    const told = async () =>
      (await Promise.all(readers.map((p) => as(p, waits())))).flat().map((r) => r.waits);
    expect(await told()).toEqual([false, false, false]);
    expect(await as(both, choice(erasure, 'note', noteElsewhere))).toEqual([{ left: 0 }]);
    const [done] = await as(exec, eraseAll(erasure));
    expect(JSON.stringify(done?.answer)).toContain(order);
    expect(await told()).toEqual([true, true, true]);
    for (const [who, on] of [
      [await createTestPrincipal('hr_admin', [1]), account],
      [await createTestPrincipal('executive', [3]), account],
      [exec, newId()],
    ] as const) {
      expect((await failure(as(who, waits(on)))).code).toBe('42501');
    }
    expect((await failure(withoutContext(waits()))).code).toBe('42501');
    for (const [state, column] of [
      ['answered', 'answer'],
      ['refused', 'refused_reason'],
    ] as const) {
      const close = sql`update privacy_requests set state = ${state}, ${sql.identifier(column)} = 'All done',
                          closed_at = now() where id = ${erasure}::uuid`;
      expect(await failure(as(exec, close)), state).toMatchObject({
        constraint: 'privacy_erasure_waiting',
      });
      // Not even as the owner of the table.
      const byOwner = asMigrator((m) =>
        state === 'answered'
          ? m`update privacy_requests set state = 'answered', answer = 'All done', closed_at = now() where id = ${erasure}`
          : m`update privacy_requests set state = 'refused', refused_reason = 'No', closed_at = now() where id = ${erasure}`,
      );
      expect(await failure(byOwner), state).toMatchObject({
        constraint: 'privacy_erasure_waiting',
      });
    }
    // The record of what was done is written by the definers alone.
    const rewritten = sql`update privacy_requests set erasure_json = '{}'::jsonb where id = ${erasure}::uuid`;
    expect((await failure(as(exec, rewritten))).code).toBe('42501');
    // The order still under way: nothing to erase yet, and nothing changes.
    const before = await as(exec, sql`select address from customer_sites where id = ${site}::uuid`);
    expect(before).toEqual([{ address: `${tag} road` }]);
    expect(await failure(as(exec, eraseAll(erasure)))).toMatchObject({
      constraint: 'privacy_orders_under_way',
    });
    expect(
      await as(exec, sql`select address from customer_sites where id = ${site}::uuid`),
    ).toEqual(before);
    // Its day moves by the notice scan alone, as the order closes: not by a person, nor by the scan
    // of another company or while the order is open.
    const ready = sql`select request_id, user_ids from app.notice_erasures_ready(1::smallint, '2099-01-31')`;
    const stands = () =>
      asMigrator(
        (m) => m<{ due: string; ready: boolean }[]>`
          select due_on::text as due, ready_at is not null as ready from privacy_requests where id = ${erasure}`,
      );
    const [due] = await stands();
    const workers = await createTestPrincipal('system:workers', [1]);
    for (const who of [exec, await createTestPrincipal('system:workers', [2])])
      expect((await failure(as(who, ready))).code).toBe('42501');
    expect((await failure(withoutContext(ready))).code).toBe('42501');
    const mine = async () =>
      (await as(workers, ready)).filter((r) => r.request_id === erasure) as unknown as {
        user_ids: string[];
      }[];
    expect(await mine()).toEqual([]);
    // Closed, what waited goes. Then the request is answered, and never refused.
    await asMigrator(
      (m) =>
        m`update sales_orders set state = 'cancelled', cancel_reason = 'Not wanted' where id = ${order}`,
    );
    for (const move of [
      sql`update privacy_requests set due_on = '2099-01-31' where id = ${erasure}::uuid`,
      sql`update privacy_requests set ready_at = now() where id = ${erasure}::uuid`,
    ])
      expect((await failure(as(exec, move))).code).toBe('42501');
    expect(await stands()).toEqual([due]);
    const staff = async (roleKey: RoleKey, entityId = 1) =>
      (await createTestUser([{ entityId, roleKey }])).id;
    const holder = await staff('executive');
    const others = [await staff('executive', 2), await staff('general_manager')];
    const people = await mine();
    expect(people).toHaveLength(1);
    expect(people[0]?.user_ids).toContain(holder);
    for (const id of others) expect(people[0]?.user_ids).not.toContain(id);
    expect(await stands()).toEqual([{ due: '2099-01-31', ready: true }]);
    expect(await mine()).toEqual([]);
    // Not even the owner of the table moves it again, or back.
    for (const day of ['2099-02-28', due?.due ?? ''])
      expect(
        await failure(
          asMigrator((m) => m`update privacy_requests set due_on = ${day} where id = ${erasure}`),
        ),
        day,
      ).toMatchObject({ constraint: 'privacy_request_transition_not_allowed' });
    await as(exec, eraseAll(erasure));
    expect(
      await failure(
        asMigrator(
          (m) =>
            m`update privacy_requests set state = 'refused', refused_reason = 'No', closed_at = now() where id = ${erasure}`,
        ),
      ),
    ).toMatchObject({ constraint: 'privacy_erased_not_refused' });
    expect(await told()).toEqual([false, false, false]);
  });
});

describe('a row of the append-only tables named by its own id', () => {
  const [ok, refusedTry, unnamed, said] = [newId(), newId(), newId(), newId()];
  const input = { body: 'Gate is on the left', accountId: account };
  beforeAll(async () => {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [id, outcome] of [
          [ok, 'ok'],
          [refusedTry, 'failed'],
          [unnamed, 'ok'],
        ] as const)
          await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                     aggregate_type, aggregate_id, outcome, error_code, input_json)
            values (${id}, 1, ${exec.id}, 'user', 'crm.note.add', 'account', ${account}, ${outcome},
                    ${outcome === 'ok' ? null : 'conflict'}, ${tx.json(input)})`;
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${said}, 1, ${account}, 'note', ${exec.id}, 'Gate is on the left')`;
      }),
    );
  });

  /** One statement as the tables' owner, with these ids in the scope, always taken back. */
  async function tried(scope: string[], statement: string): Promise<string> {
    const back = new Error('taken back');
    try {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          for (const id of scope)
            await tx`insert into app.lead_anonymise_scope (tx, subject_id) values (pg_current_xact_id(), ${id})`;
          const { count } = await tx.unsafe(statement);
          expect(count).toBe(1);
          throw back;
        }),
      );
    } catch (e) {
      return e === back ? 'done' : (e as Error).message;
    }
    return 'kept';
  }
  const blank = (id: string) =>
    `update audit_logs set input_json = app.audit_blank(input_json) where id = '${id}'`;
  const rid = (id: string) => `delete from activities where id = '${id}'`;

  it('is not opened by that alone', async () => {
    for (const id of [ok, refusedTry]) {
      expect(await tried([id], blank(id))).toMatch(/append-only/);
      // Nor beside a record that is no person: a lead, or another row.
      expect(await tried([id, lead, unnamed], blank(id))).toMatch(/append-only/);
    }
    expect(await tried([said], rid(said))).toMatch(/append-only/);
  });

  it('is opened while a person is erased, to the blanking of that row and nothing else', async () => {
    for (const id of [ok, refusedTry]) expect(await tried([id, asker], blank(id))).toBe('done');
    expect(await tried([said, asker], rid(said))).toBe('done');
    // A row not named, another change, and a removal stay refused.
    expect(await tried([ok, asker], blank(unnamed))).toMatch(/append-only/);
    expect(await tried([ok, asker], rid(said))).toMatch(/append-only/);
    for (const change of [
      `update audit_logs set input_json = '{}'::jsonb where id = '${ok}'`,
      `update audit_logs set input_json = app.audit_without_personal(input_json) where id = '${ok}'`,
      `update audit_logs set input_json = app.audit_blank(input_json), outcome = 'denied' where id = '${ok}'`,
      `delete from audit_logs where id = '${ok}'`,
    ])
      expect(await tried([ok, asker], change), change).toMatch(/append-only/);
  });
});
