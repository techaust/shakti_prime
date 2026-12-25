import { newId, type Principal, type PrivacyItemDto } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { setLeadQualification } from '../../src/commands/crm/lead-qualification';
import { setLeadPerson } from '../../src/commands/crm/set-lead-person';
import { loadCallLead } from '../../src/queries/calls/call-queue';
import { listPrivacyLeftOut } from '../../src/queries/privacy/items';
import {
  asked,
  askedExecutive,
  brought,
  caseOf,
  contact,
  copyOf,
  fatherAndSon,
  leadState,
  noted,
} from './asked-support';
import {
  choose,
  erase,
  inHand,
  itemsOf,
  join,
  placesOf,
  reasonOf,
  run,
  undo,
} from './erasure-support';
import { arrives, forKnown, known, nameOf, number, said, typed } from './lead-person-support';

/**
 * Whose words go to whom, once somebody has pressed "Who asked?" (docs/runs/phase7/fu-lead-asker.md,
 * the data mends of 25-12-2026). An enquiry nobody could name is answered only when the one it was is
 * named; until then what it brought is in nobody's copy and is asked about at every erasure it could
 * be of. And an enquiry of somebody who stays never goes with another who asked on it. Each erasure
 * is judged on what is gone and on what remains, for the one who goes and the one who stays.
 */

let exec: Principal;
beforeAll(async () => {
  exec = await askedExecutive();
});
afterAll(closeDb);
vi.setConfig({ testTimeout: 90_000 });

type Person = Record<string, unknown>;
const theOne = (contactId: string | undefined, phone?: string): Person => ({
  kind: 'known',
  contactId: contactId ?? '',
  ...(phone === undefined ? {} : { phone }),
});
const someoneNew = (name: string, phone?: string): Person => ({
  kind: 'new',
  name,
  role: 'family',
  ...(phone === undefined ? {} : { phone }),
});

/** "Who asked?" answered on the lead, by whoever works it. */
async function whoAsked(lead: string, person: Person) {
  const [askedBy] = await asMigrator(
    (m) => m<{ id: string; name: string }[]>`
      select c.id, c.name from opportunities o join contacts c on c.id = o.contact_id where o.id = ${lead}`,
  );
  return run<{ contactId: string; notSent: number }>(exec, setLeadPerson, {
    entityId: 1,
    opportunityId: lead,
    person,
    reason: 'He said so on the phone',
    seen: { askedBy: askedBy ?? null },
  });
}
const bar = (lead: string) =>
  asPrincipal(exec, (ctx) => loadCallLead(ctx, { entityId: 1, opportunityId: lead }));

/** One more of the customer's people, with a number of their own or none. */
async function addPerson(account: string, name: string, phone?: string): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into contacts (id, name, created_by) values (${id}, ${name}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${id}, 'family', ${exec.id})`;
      if (phone !== undefined) {
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${id}, ${phone}, true, ${exec.id})`;
      }
    }),
  );
  return id;
}

const holdsNone = (copy: unknown, values: readonly string[]) => {
  const text = JSON.stringify(copy);
  for (const value of values) expect(text, value).not.toContain(value);
};
const facts = async (lead: string) =>
  (
    await asMigrator(
      (m) => m<{ number: string | null; bill: string | null }[]>`
        select discom_consumer_no as number, monthly_bill_rupees::text as bill
          from lead_qualifications where opportunity_id = ${lead}`,
    )
  )[0];
const archivedAt = async (lead: string) =>
  (
    await asMigrator(
      (m) => m<{ archived: boolean; erased: boolean }[]>`
        select archived_at is not null as archived, anonymised_at is not null as erased
          from opportunities where id = ${lead}`,
    )
  )[0];
const kinds = (items: readonly PrivacyItemDto[]) => items.map((i) => i.kind).sort();

describe('"Who asked?" after a form nobody could name', () => {
  /** The ways the press says nothing of the form: each leaves its words the stranger's. */
  const PRESSES = [
    [
      'the person already there',
      (f: Awaited<ReturnType<typeof fatherAndSon>>) =>
        Promise.resolve({ who: f.person, person: theOne(f.person) }),
    ],
    [
      'another one of theirs',
      async (f: Awaited<ReturnType<typeof fatherAndSon>>) => {
        const sita = await addPerson(f.account, nameOf('Sita'), number());
        return { who: sita, person: theOne(sita) };
      },
    ],
    [
      'another one of theirs with "Add a number"',
      async (f: Awaited<ReturnType<typeof fatherAndSon>>) => {
        const sita = await addPerson(f.account, nameOf('Sita'));
        return { who: sita, person: theOne(sita, number()) };
      },
    ],
    [
      'somebody new under another name',
      () => Promise.resolve({ who: undefined, person: someoneNew(nameOf('Mahesh'), number()) }),
    ],
  ] as const;

  it.each(PRESSES)('gives its words to nobody when it names %s', async (_, press) => {
    const f = await fatherAndSon();
    const { who, person } = await press(f);
    const { contactId } = await whoAsked(f.lead, person);
    const named = who ?? contactId;
    expect((await said(f.lead, 'person_set')).at(-1)).not.toHaveProperty('answers');
    // The lead's own page says it still, too.
    expect((await bar(f.lead)).anotherAsked).toEqual({ name: f.son });
    for (const one of new Set([f.person, named])) {
      const { copy } = await caseOf(one);
      holdsNone(copy, [...f.values, '7431']);
      expect(copy.askedByOthers).toBe(true);
      const requestId = await inHand('erasure', contact(one));
      expect(await asked(requestId)).toEqual(
        expect.arrayContaining([`note: ${f.son}`, `note: ${f.sons.message}`]),
      );
    }
  });

  it('gives a number to a person on their own lead, and them nothing of the form', async () => {
    const phone = number();
    const [mohan, sitaName] = [nameOf('Mohan'), nameOf('Sita')];
    const k = await known([{ name: mohan, phone }]);
    const sita = await addPerson(k.account, sitaName);
    const lead = (await forKnown(k.account, { contactId: sita })).id;
    const own = await noted(k.account, lead, 'Drip for the orchard');
    const sons = brought();
    const son = nameOf('Vikas');
    await arrives('website', { name: son, phone }, sons);
    await whoAsked(lead, theOne(sita, number()));
    const copy = await copyOf(sita);
    holdsNone(copy, [son, sons.message, sons.qualification.discomConsumerNo, '7431']);
    expect(JSON.stringify(copy)).toContain(own);
    expect(copy.askedByOthers).toBe(true);
    const requestId = await inHand('erasure', contact(sita));
    expect(await asked(requestId)).toEqual(
      expect.arrayContaining(['lead: Farmer Pumps', `note: ${son}`, `note: ${sons.message}`]),
    );
  });

  it('gives a lead nobody was known for to the one named, up to the stranger’s form', async () => {
    const phone = number();
    const k = await known([
      { name: nameOf('Mohan'), phone },
      { name: nameOf('Sita'), phone },
    ]);
    const sita = k.people[1];
    const { leadId: lead } = await arrives('ivr', { phone });
    const own = await noted(k.account, lead, 'She wants a pump for the lower well');
    const sons = brought();
    const son = nameOf('Vikas');
    await arrives('website', { name: son, phone }, sons);
    await whoAsked(lead, theOne(sita));
    const [made] = await said(lead, 'lead_created');
    expect(made).toMatchObject({ asker: 'unknown' });
    const copy = await copyOf(sita);
    expect(JSON.stringify(copy)).toContain(own);
    holdsNone(copy, [son, sons.message, sons.qualification.discomConsumerNo, '7431']);
    expect((await bar(lead)).anotherAsked).toEqual({ name: son });
  });

  it('gives them to the one it was, once they are named by the name it gave', async () => {
    const f = await fatherAndSon();
    const { contactId: son } = await whoAsked(f.lead, someoneNew(f.son.toUpperCase(), number()));
    expect((await bar(f.lead)).anotherAsked).toBeNull();
    const copy = await copyOf(son);
    // Who the lead named before may have written the rest, so only his own words are his to have.
    expect(JSON.stringify(copy)).toContain(f.sons.message);
    holdsNone(copy, [f.father, f.phone.slice(-10), f.own]);
    holdsNone(await copyOf(f.person), f.values);
    // And both are asked about at either's erasure.
    for (const one of [f.person, son]) {
      expect(await asked(await inHand('erasure', contact(one)))).toEqual(
        expect.arrayContaining([`note: ${f.own}`, `note: ${f.sons.message}`]),
      );
    }
  });

  it('answers every form under that name, however often he asked', async () => {
    const f = await fatherAndSon();
    const again = [brought(), brought()];
    for (const words of again) await arrives('website', { name: f.son, phone: f.phone }, words);
    const { contactId: son } = await whoAsked(f.lead, someoneNew(f.son, number()));
    const text = JSON.stringify(await copyOf(son));
    for (const words of [f.sons, ...again]) expect(text).toContain(words.message);
    expect((await bar(f.lead)).anotherAsked).toBeNull();
  });

  it('answers nothing when two of the customer’s people have that name', async () => {
    const f = await fatherAndSon();
    await addPerson(f.account, f.son, number());
    const second = await addPerson(f.account, f.son, number());
    await whoAsked(f.lead, theOne(second));
    expect((await bar(f.lead)).anotherAsked).toEqual({ name: f.son });
    holdsNone(await copyOf(second), [f.sons.message, f.sons.qualification.discomConsumerNo]);
  });

  it('is answered by no entry that does not say so, as those written before did not', async () => {
    const f = await fatherAndSon();
    const { contactId: son } = await whoAsked(f.lead, someoneNew(f.son, number()));
    expect(await said(f.lead, 'person_set')).toEqual([
      expect.objectContaining({ answers: expect.any(String) as string }),
    ]);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update activities set payload_json = payload_json - 'answers'
                  where opportunity_id = ${f.lead} and type = 'person_set'`;
      }),
    );
    expect((await bar(f.lead)).anotherAsked).toEqual({ name: f.son });
    for (const one of [f.person, son]) {
      holdsNone(await copyOf(one), [f.sons.message, f.sons.qualification.discomConsumerNo]);
      expect(await asked(await inHand('erasure', contact(one)))).toEqual(
        expect.arrayContaining([`note: ${f.sons.message}`]),
      );
    }
  });

  it.each(
    (['the person already there', 'another one of theirs', '"Add a number"'] as const).flatMap(
      (press) => (['before', 'after'] as const).map((order) => [press, order] as const),
    ),
  )(
    'keeps them the stranger’s when the press, with %s, comes %s an erasure',
    async (press, order) => {
      const phone = number();
      const [mohan, sitaName, son] = [nameOf('Mohan'), nameOf('Sita'), nameOf('Vikas')];
      const k = await known([{ name: mohan, phone }]);
      const father = k.people[0] ?? '';
      const adds = press === '"Add a number"';
      const sita = await addPerson(k.account, sitaName, adds ? undefined : number());
      // On her own lead, but for the press that gives it to her.
      const hers = press !== 'another one of theirs';
      const lead = (await forKnown(k.account, { contactId: hers ? sita : father })).id;
      const own = await noted(k.account, lead, 'Pump for the lower well');
      const sons = brought();
      await arrives('website', { name: son, phone }, sons);
      const values = [son, sons.message, sons.qualification.discomConsumerNo];
      const pressed = () => whoAsked(lead, theOne(sita, adds ? number() : undefined));

      if (order === 'before') await pressed();
      const done = await erase(contact(father), (i) =>
        i.kind === 'lead' || i.kind === 'answers' || i.text === son || i.text === sons.message
          ? 'keep'
          : 'erase',
      );
      if (order === 'after') await pressed();
      expect(done.asked.map((i) => i.text)).toEqual(expect.arrayContaining([son, sons.message]));
      // Gone with him: his name, his number, and what was his on the lead.
      expect(await placesOf([mohan, phone.slice(-10)])).toEqual([]);
      if (!hers) expect(await placesOf([own])).toEqual([]);
      // Left: the lead, hers, with the stranger's words on it, which are in no copy of hers.
      expect(await leadState(lead)).toEqual({ erased: false, person: sita });
      expect(await placesOf([sons.message])).toContain('activities.body');
      expect((await bar(lead)).anotherAsked).toEqual({ name: son });
      const copy = await copyOf(sita);
      holdsNone(copy, [...values, '7431']);
      if (hers) expect(JSON.stringify(copy)).toContain(own);
      expect(copy.askedByOthers).toBe(true);
      expect(await asked(await inHand('erasure', contact(sita)))).toEqual(
        expect.arrayContaining([`note: ${son}`, `note: ${sons.message}`]),
      );
    },
  );
});

describe('an enquiry of somebody who stays, on which another asked', () => {
  /** Naresh and Mahesh on one customer; Mahesh asked again, from his own number, on Naresh's lead. */
  async function brothers() {
    const [naresh, mahesh] = [
      { name: nameOf('Naresh'), phone: number() },
      { name: nameOf('Mahesh'), phone: number() },
    ];
    const k = await known([naresh, mahesh]);
    const [n, m] = [k.people[0] ?? '', k.people[1] ?? ''];
    const lead = (await forKnown(k.account, { contactId: n })).id;
    const own = await noted(k.account, lead, 'Rooftop for the new house');
    const before = String(Date.now()).slice(-7) + testTag(4);
    await run(exec, setLeadQualification, {
      entityId: 1,
      opportunityId: lead,
      facts: { discomConsumerNo: before },
    });
    const words = { ...brought(), qualification: { monthlyBillRupees: 8642 } };
    await arrives('website', mahesh, words);
    return { account: k.account, naresh, mahesh, n, m, lead, own, before, words };
  }

  it('is never offered whole: only what stands on it since, with what was answered since', async () => {
    const f = await brothers();
    const requestId = await inHand('erasure', contact(f.m));
    const items = await itemsOf(requestId);
    expect(kinds(items)).toEqual(['answers', 'note']);
    expect(items.find((i) => i.kind === 'answers')).toMatchObject({
      recordId: f.lead,
      answers: { consumerNo: null, monthlyBill: '8642.00', sizings: 0 },
      archives: false,
      enquiry: {
        theirs: false,
        names: f.naresh.name,
        asked: [{ how: 'asked', name: f.mahesh.name }],
      },
    });
    const done = await erase(contact(f.m), 'erase');
    expect(done.erased).toMatchObject({ qualifications: 1, notes: 1 });
    // Mahesh is gone, with his words and his bill.
    expect(await placesOf([f.mahesh.name, f.mahesh.phone.slice(-10), f.words.message])).toEqual([]);
    // Naresh's enquiry is as it was: his, in work, with his number and his note.
    expect(await archivedAt(f.lead)).toEqual({ archived: false, erased: false });
    expect(await leadState(f.lead)).toEqual({ erased: false, person: f.n });
    expect(await facts(f.lead)).toEqual({ number: f.before, bill: null });
    expect(await placesOf([f.own])).toContain('activities.body');
    expect(JSON.stringify(await copyOf(f.n))).toContain(f.own);
  });

  it('keeps the other’s answers when they are chosen to stay, and the answer says so', async () => {
    const f = await brothers();
    const done = await erase(contact(f.m), 'keep');
    expect(done.kept).toContainEqual({ record: 'answers', count: 1, reason: 'may_be_others' });
    expect(await facts(f.lead)).toEqual({ number: f.before, bill: '8642.00' });
  });

  it('goes with the one it names, but for what is chosen to stay, and the other keeps his', async () => {
    const f = await brothers();
    const done = await erase(contact(f.n), (i) =>
      i.kind === 'lead' || i.text === f.words.message ? 'keep' : 'erase',
    );
    // It names him, so nobody says that it could not be told whose it is.
    expect(done.kept).toContainEqual({ record: 'leads', count: 1, reason: 'others_asked' });
    expect(done.kept).not.toContainEqual(
      expect.objectContaining({ record: 'leads', reason: 'may_be_others' }),
    );
    expect(await placesOf([f.naresh.name, f.naresh.phone.slice(-10), f.own])).toEqual([]);
    // Mahesh is there to call, so the enquiry stays in work.
    expect(await archivedAt(f.lead)).toEqual({ archived: false, erased: false });
    expect(JSON.stringify(await copyOf(f.m))).toContain(f.words.message);
  });

  it('gives the one who asked on it his own words, and tells him so', async () => {
    const f = await brothers();
    const his = await copyOf(f.m);
    expect(JSON.stringify(his)).toContain(f.words.message);
    holdsNone(his, [f.own, f.before, '8642', f.naresh.name]);
    expect(his).toMatchObject({ askedOnOthers: true, askedByOthers: false });
    const theOthers = await copyOf(f.n);
    holdsNone(theOthers, [f.words.message, '8642', f.mahesh.name]);
    expect(theOthers).toMatchObject({ askedOnOthers: false, askedByOthers: true });
  });

  it('asks about every answer where its entry does not say what stood before', async () => {
    const f = await brothers();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update activities set payload_json = payload_json - 'factsBefore'
                  where opportunity_id = ${f.lead} and type = 'enquiry_repeated'`;
      }),
    );
    const items = await itemsOf(await inHand('erasure', contact(f.m)));
    expect(items.find((i) => i.kind === 'answers')?.answers).toMatchObject({
      consumerNo: f.before,
      monthlyBill: '8642.00',
    });
  });

  it('takes what the staff wrote down since from the audit trail with it', async () => {
    const f = await fatherAndSon();
    const [first, last] = [f.sons.qualification.discomConsumerNo, `9${testTag(9)}`];
    await run(exec, setLeadQualification, {
      entityId: 1,
      opportunityId: f.lead,
      facts: { discomConsumerNo: last },
    });
    const call = await noted(f.account, f.lead, 'The son wants it before the rains');
    expect(await placesOf([last])).toContain('audit_logs.after_json');
    expect(await placesOf([call])).toContain('audit_logs.input_json');
    // The son, by his father's number, on a customer of his own.
    const son = (await known([{ name: f.son, phone: f.phone }])).people[0];
    await erase(contact(son), 'erase');
    expect(await placesOf([first, last, call, f.sons.message, f.son])).toEqual([]);
    expect(await leadState(f.lead)).toEqual({ erased: false, person: f.person });
    expect(await placesOf([f.own])).toContain('activities.body');
  });

  it('gives up a sizing made since, and nothing made before', async () => {
    const f = await brothers();
    const [old, since] = [newId(), newId()];
    const inputs = { headM: Number(`4${String(Date.now()).slice(-7)}`) };
    await asMigrator(async (m) => {
      await m`insert into sizings (id, entity_id, opportunity_id, kind, engine_version, inputs_json, result_json, in_bounds, created_by, created_at)
        select ${old}, 1, ${f.lead}, 'pump', 'test', ${m.json(inputs)}, '{}', true, ${exec.id},
               (select min(created_at) from activities where opportunity_id = ${f.lead})`;
      await m`insert into sizings (id, entity_id, opportunity_id, kind, engine_version, inputs_json, result_json, in_bounds, created_by)
        values (${since}, 1, ${f.lead}, 'pump', 'test', ${m.json(inputs)}, '{}', true, ${exec.id})`;
    });
    // Neither copy has what was worked out after the other asked.
    expect((await copyOf(f.n)).sizings).toHaveLength(1);
    expect((await copyOf(f.m)).sizings).toEqual([]);
    const items = await itemsOf(await inHand('erasure', contact(f.m)));
    expect(items.find((i) => i.kind === 'answers')?.answers?.sizings).toBe(1);
    await erase(contact(f.m), 'erase');
    const rows = await asMigrator(
      (m) => m<{ id: string; blank: boolean }[]>`
        select id, inputs_json = '{}'::jsonb as blank from sizings where opportunity_id = ${f.lead}`,
    );
    expect(new Map(rows.map((r) => [r.id, r.blank]))).toEqual(
      new Map([
        [old, false],
        [since, true],
      ]),
    );
  });

  it('leaves an order made since out of the copy of the one it names', async () => {
    const f = await fatherAndSon();
    const no = `SP/SO/2098-99/${testTag(8)}`;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, opportunity_id, quote_id, account_type,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${newId()}, 1, ${no}, '2098-99', ${f.account}, ${f.lead}, ${newId()}, 'farm', ${tierId('dealer')},
                  '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${exec.id}, ${exec.id})`;
      }),
    );
    const copy = await copyOf(f.person);
    expect(copy.orders).toEqual([]);
    holdsNone(copy, [no]);
  });
});

describe('the entry of a lead typed in for a customer known before', () => {
  it('says who asked, or that nobody could be told; one with a new customer needs neither', async () => {
    const phone = number();
    const k = await known([
      { name: nameOf('Mohan'), phone },
      { name: nameOf('Sita'), phone: number() },
    ]);
    const more = { pipelineKey: 'residential_rooftop' };
    const named = await forKnown(k.account, { contactId: k.people[1] });
    const nobody = await forKnown(k.account, more);
    expect(await said(named.id, 'lead_created')).toMatchObject([{ contactId: k.people[1] }]);
    expect(await said(nobody.id, 'lead_created')).toMatchObject([{ asker: 'unknown' }]);
    // Once somebody is named on it, it is theirs from its start.
    const own = await noted(k.account, nobody.id, 'Rooftop for the cold store');
    await whoAsked(nobody.id, theOne(k.people[0]));
    expect(JSON.stringify(await copyOf(k.people[0]))).toContain(own);
    holdsNone(await copyOf(k.people[1]), [own]);
    const fresh = await typed({ name: nameOf('Suresh'), phone: number() });
    const [entry] = await said(fresh.id, 'lead_created');
    expect(entry).not.toHaveProperty('contactId');
    expect(entry).not.toHaveProperty('asker');
  });
});

describe('a lead made while two customers were joined', () => {
  /** Bhanu asks for himself on the joined customer, by a form with his village; then it is undone. */
  async function parted() {
    const [asha, bhanu] = [
      { name: nameOf('Asha'), phone: number() },
      { name: nameOf('Bhanu'), phone: number() },
    ];
    const [a, b] = [await known([asha]), await known([bhanu])];
    const merged = await join(a.account, b.account);
    const words = brought();
    const village = `Vill ${testTag(9)}`;
    const made = await arrives('website', bhanu, { ...words, site: { village } });
    expect(made.outcome).toBe('created');
    const lead = made.leadId;
    expect(await said(lead, 'lead_created')).toMatchObject([{ contactId: b.people[0] }]);
    await undo(merged.id);
    expect(await leadState(lead)).toEqual({ erased: false, person: null });
    const gone = [words.message, words.qualification.discomConsumerNo, village];
    return { a: a.people[0], b: b.people[0], asha, bhanu, lead, words, village, gone };
  }

  it('is in the copy of the one who made it as far as he wrote it, and in no other', async () => {
    const f = await parted();
    const hers = await caseOf(f.a);
    expect(hers.copy.leads).toEqual([]);
    expect(hers.copy.sites).toEqual([]);
    holdsNone(hers.copy, [...f.gone, '7431']);
    expect(hers.copy.askedByOthers).toBe(true);
    const { items } = await asPrincipal(exec, (ctx) =>
      listPrivacyLeftOut(ctx, { entityId: 1, requestId: hers.requestId }),
    );
    expect(items).toMatchObject([
      { recordId: f.lead, enquiry: { asked: [{ how: 'asked', name: f.bhanu.name }] } },
    ]);
    expect(JSON.stringify(await copyOf(f.b))).toContain(f.words.message);
  });

  it.each(['hers', 'his'])('is asked about at %s, with its village, and goes', async (whose) => {
    const f = await parted();
    const person = whose === 'hers' ? f.a : f.b;
    const requestId = await inHand('erasure', contact(person));
    expect(kinds(await itemsOf(requestId))).toEqual(['lead', 'note', 'site']);
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
    await erase(contact(person), 'erase');
    expect(await placesOf(f.gone)).toEqual([]);
    // The other of the two is as they were.
    const other = whose === 'hers' ? f.bhanu : f.asha;
    expect(await placesOf([other.name])).toContain('contacts.name');
  });

  it('is not hers either when it was only said to be his', async () => {
    const [asha, bhanu] = [
      { name: nameOf('Asha'), phone: number() },
      { name: nameOf('Bhanu'), phone: number() },
    ];
    const [a, b] = [await known([asha]), await known([bhanu])];
    // Hers from before the two were joined, and made nobody's by the undoing.
    const lead = (await forKnown(a.account)).id;
    const merged = await join(a.account, b.account);
    await whoAsked(lead, theOne(b.people[0]));
    const his = await noted(a.account, lead, 'He wants two panels more');
    await undo(merged.id);
    const copy = await copyOf(a.people[0]);
    holdsNone(copy, [his]);
    expect(copy.leads).toEqual([]);
    for (const one of [a.people[0], b.people[0]]) {
      expect(await asked(await inHand('erasure', contact(one)))).toContain(`note: ${his}`);
    }
    // Chosen to go with him, it is gone from the audit trail of her customer too.
    await erase(contact(b.people[0]), 'erase');
    expect(await placesOf([his, bhanu.name])).toEqual([]);
    expect(await placesOf([asha.name])).toContain('contacts.name');
  });
});

describe('an enquiry kept on a customer whose last person is erased', () => {
  it('is archived, since nobody is left to call, and the question says so', async () => {
    const f = await fatherAndSon();
    const requestId = await inHand('erasure', contact(f.person));
    expect((await itemsOf(requestId)).map((i) => [i.kind, i.archives])).toEqual(
      expect.arrayContaining([
        ['lead', true],
        ['note', false],
      ]),
    );
    await erase(contact(f.person), 'keep');
    expect(await archivedAt(f.lead)).toEqual({ archived: true, erased: false });
    // What the son wrote is kept as it was chosen.
    expect(await placesOf([f.sons.message])).toEqual(['activities.body']);
  });

  it('stays in work where somebody of the customer is left, and is said to', async () => {
    const f = await fatherAndSon();
    await addPerson(f.account, nameOf('Sita'), number());
    const requestId = await inHand('erasure', contact(f.person));
    expect((await itemsOf(requestId)).filter((i) => i.archives)).toEqual([]);
    await erase(contact(f.person), 'keep');
    expect(await archivedAt(f.lead)).toEqual({ archived: false, erased: false });
  });
});

describe('the rights of the functions behind it', () => {
  it('tells what a copy leaves out only to whoever answers such cases in the company', async () => {
    const f = await fatherAndSon();
    const { requestId } = await caseOf(f.person);
    const call = (who: Principal, entityId = 1) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(
          sql`select record_id from app.privacy_copy_left_out(${entityId}::smallint, ${requestId}::uuid)`,
        ),
      );
    expect(await call(exec)).toHaveLength(1);
    // Called past the read, which refuses by itself.
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(call(caller)).rejects.toMatchObject({ cause: { code: '42501' } });
    const elsewhere = await createTestPrincipal('executive', [2]);
    await expect(call(elsewhere)).rejects.toMatchObject({ cause: { code: '42501' } });
    expect(await call(elsewhere, 2)).toHaveLength(0);
  });

  it('tells who asked as far as the caller reads the history, and nothing in another company', async () => {
    const f = await fatherAndSon();
    const call = (who: Principal, reader: boolean) =>
      withRequestContext(
        who,
        {},
        async ({ tx }) =>
          (await tx.execute(
            sql`select how from app.lead_asked(array[${f.lead}::uuid])`,
          )) as unknown as { how: string }[],
        { reader },
      );
    const elsewhere = await createTestPrincipal('executive', [2]);
    // On both pools.
    for (const reader of [false, true]) {
      expect((await call(exec, reader)).map((r) => r.how)).toEqual(
        expect.arrayContaining(['asked', 'other']),
      );
      expect(await call(elsewhere, reader)).toHaveLength(0);
    }
  });
});

describe('one name twice on a customer', () => {
  it('is two people when their numbers differ, else one to be chosen from the list', async () => {
    const f = await fatherAndSon();
    expect(await reasonOf(whoAsked(f.lead, someoneNew(f.father)))).toBe('lead_person_known');
    expect(await reasonOf(whoAsked(f.lead, someoneNew(f.father, f.phone)))).toBe(
      'lead_person_known',
    );
    const { contactId } = await whoAsked(f.lead, someoneNew(f.father, number()));
    expect(contactId).not.toBe(f.person);
  });
});
