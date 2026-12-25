import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal, testTag } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTask } from '../../src/commands/crm/tasks';
import { addNote } from '../../src/commands/crm/customer';
import { takeEnquiry } from '../../src/commands/crm/take-enquiry';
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
} from './asked-support';
import {
  accounts,
  BLANK,
  choose,
  eraseNow,
  erase,
  inHand,
  itemsOf,
  join,
  placesOf,
  reasonOf,
  run,
  undo,
} from './erasure-support';
import { arrives, forKnown, known, namesGiven, nameOf, number } from './lead-person-support';

/**
 * Somebody else's words on a person's enquiry (docs/runs/phase7/fu-lead-asker.md, the fix round,
 * rulings 2, 4 and 5): a son who fills in the form from his father's phone, under his own name, and
 * a person who asked on another customer's lead while the two were joined. What they brought is in
 * nobody else's copy, and the office is asked about it at the erasure of either. Every name, number
 * and word here is made up.
 */

let exec: Principal;
beforeAll(async () => {
  exec = await askedExecutive();
});
afterAll(closeDb);
vi.setConfig({ testTimeout: 90_000 });

/** What the case tells of the enquiries its copy leaves out, or leaves out from a day on. */
const leftOut = async (requestId: string, who = exec) =>
  (await asPrincipal(who, (ctx) => listPrivacyLeftOut(ctx, { entityId: 1, requestId }))).items;

describe('a son who asks from his father’s phone under his own name', () => {
  it('is not in his father’s copy: not his name, words, consumer number or bill', async () => {
    const f = await fatherAndSon();
    const later = `Call the son at home ${testTag(10)}`;
    await run(exec, createTask, {
      entityId: 1,
      opportunityId: f.lead,
      kind: 'callback',
      title: later,
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      assigneeId: exec.id,
    });
    const copy = await copyOf(f.person);
    const text = JSON.stringify(copy);
    for (const value of [...f.values, '7431', later]) expect(text, value).not.toContain(value);
    // The father's own enquiry, and what stood on it before, are his still.
    expect(copy.leads).toHaveLength(1);
    expect(text).toContain(f.own);
    expect(text).toContain(f.phone);
  });

  it('is told in the case with what is known, and in the copy without a name', async () => {
    const f = await fatherAndSon();
    const { requestId, copy } = await caseOf(f.person);
    expect(copy.askedByOthers).toBe(true);
    const items = await leftOut(requestId);
    expect(items).toMatchObject([
      {
        kind: 'lead',
        recordId: f.lead,
        enquiry: {
          theirs: true,
          names: f.father,
          asked: [{ how: 'given', name: f.son, phoneLast4: f.phone.slice(-4) }],
        },
      },
    ]);
    // Not in another company, nor without the right to answer such cases, nor for another kind.
    const other = await createTestPrincipal('executive', [2]);
    await expect(leftOut(requestId, other)).rejects.toMatchObject({ code: 'forbidden' });
    const blind = {
      ...exec,
      permissions: exec.permissions.filter((g) => g.key !== 'privacy.write'),
    };
    await expect(leftOut(requestId, blind)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await leftOut(await inHand('erasure', contact(f.person)))).toEqual([]);
    // Somebody whose enquiries nobody else asked on is told of none.
    const alone = await known([{ name: nameOf('Suresh'), phone: number() }]);
    await forKnown(alone.account);
    const own = await caseOf(alone.people[0]);
    expect(own.copy.askedByOthers).toBe(false);
    expect(await leftOut(own.requestId)).toEqual([]);
  });

  it('is asked about at his father’s erasure, and stays when it is chosen to', async () => {
    const f = await fatherAndSon();
    const requestId = await inHand('erasure', contact(f.person));
    expect(await asked(requestId)).toEqual(
      ['lead: Farmer Pumps', `note: ${f.son}`, `note: ${f.sons.message}`].sort(),
    );
    // The handler is told what is known: it names him, and somebody else asked on it.
    expect((await itemsOf(requestId)).find((i) => i.kind === 'lead')?.enquiry).toEqual({
      theirs: true,
      names: f.father,
      asked: [
        {
          how: 'given',
          name: f.son,
          phoneLast4: f.phone.slice(-4),
          at: expect.any(String) as string,
        },
      ],
    });
    expect(await reasonOf(eraseNow(requestId))).toBe('privacy_erasure_choices_missing');
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'keep');
    await eraseNow(requestId);
    expect(await accounts(f.account)).toMatchObject([BLANK]);
    expect(await leadState(f.lead)).toEqual({ erased: false, person: null });
    expect(await namesGiven(f.lead)).toEqual([f.son]);
    expect(await placesOf([f.sons.message])).toEqual(['activities.body']);
    // What was the father's is gone from the enquiry that stays.
    expect(await placesOf([f.father, f.phone.slice(-10), f.own])).toEqual([]);
  });

  it('goes with his father when it is chosen to', async () => {
    const f = await fatherAndSon();
    await erase(contact(f.person), 'erase');
    expect(await leadState(f.lead)).toEqual({ erased: true, person: f.person });
    expect(await placesOf([...f.values, f.father, f.phone.slice(-10), f.own])).toEqual([]);
  });

  it.each([
    'with a number of his own on the same customer',
    'on another customer with that number',
  ])('is asked about at his own erasure, %s', async (where) => {
    const f = await fatherAndSon();
    const same = where.includes('same customer');
    let person = '';
    if (same) {
      person = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into contacts (id, name, created_by) values (${person}, ${f.son}, ${exec.id})`;
          await tx`insert into account_contacts (account_id, contact_id, role, created_by)
              values (${f.account}, ${person}, 'family', ${exec.id})`;
          await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
              values (${newId()}, ${person}, ${number()}, true, ${exec.id})`;
        }),
      );
    } else {
      person = (await known([{ name: f.son, phone: f.phone }])).people[0] ?? '';
    }
    const requestId = await inHand('erasure', contact(person));
    const items = await itemsOf(requestId);
    expect(items.map((i) => `${i.kind}: ${i.text ?? ''}`)).toEqual(
      // Never the enquiry, which is his father's: what was answered on it since, and the words.
      expect.arrayContaining([
        'answers: Farmer Pumps',
        `note: ${f.son}`,
        `note: ${f.sons.message}`,
      ]),
    );
    // His own name in it is told as the sign it is.
    expect(items.find((i) => i.text === f.son)?.namesAsker).toBe(true);
    // The father's note from before is nobody's to ask about on another customer.
    if (!same) expect(items.map((i) => i.text)).not.toContain(f.own);
    for (const item of items) {
      const his = item.text === f.son || item.text === f.sons.message;
      await choose(requestId, item, his ? 'erase' : 'keep');
    }
    await eraseNow(requestId);
    expect(await placesOf([f.son, f.sons.message])).toEqual([]);
    expect(await leadState(f.lead)).toEqual({ erased: false, person: f.person });
    expect(await placesOf([f.own])).toContain('activities.body');
  });

  it('makes a lead of his own that is nobody’s, and asked about as the rest', async () => {
    const [father, son, phone] = [nameOf('Gopal'), nameOf('Vikas'), number()];
    const k = await known([{ name: father, phone }]);
    const sons = brought();
    const made = await arrives(
      'website',
      { name: son, phone },
      { ...sons, site: { village: `Vill ${testTag(9)}` } },
    );
    expect(made.outcome).toBe('created');
    const copy = await copyOf(k.people[0]);
    expect(copy.leads).toEqual([]);
    expect(copy.sites).toEqual([]);
    const text = JSON.stringify(copy);
    for (const value of [son, sons.message, sons.qualification.discomConsumerNo]) {
      expect(text, value).not.toContain(value);
    }
    const requestId = await inHand('erasure', contact(k.people[0]));
    expect((await itemsOf(requestId)).map((i) => i.kind).sort()).toEqual([
      'lead',
      'note',
      'note',
      'site',
    ]);
  });
});

describe('a person who asked on another customer’s lead while the two were joined', () => {
  /** A and B joined, B's person writes on A's lead by the website, and the join is undone. */
  async function parted() {
    const ashaName = nameOf('Asha');
    const [a, b] = [
      await known([{ name: ashaName, phone: number() }]),
      await known([{ name: nameOf('Bhanu'), phone: number() }]),
    ];
    const lead = (await forKnown(a.account)).id;
    const own = `Drip for the orchard ${testTag(10)}`;
    await run(exec, addNote, { entityId: 1, accountId: a.account, opportunityId: lead, body: own });
    const merged = await join(a.account, b.account);
    const [bhanu] = await asMigrator(
      (m) => m<{ name: string; phone: string }[]>`
        select c.name, p.e164 as phone from contacts c join contact_phones p on p.contact_id = c.id
         where c.id = ${b.people[0] ?? ''}`,
    );
    const words = brought();
    const again = await arrives('website', bhanu ?? { phone: '' }, words);
    expect(again).toMatchObject({ leadId: lead, outcome: 'attached' });
    await undo(merged.id);
    return {
      a,
      b,
      ashaName,
      bhanuName: bhanu?.name,
      bhanuPhone: bhanu?.phone ?? '',
      lead,
      own,
      words,
      asha: a.people[0] ?? '',
      bhanu: b.people[0] ?? '',
    };
  }

  it('is not in that customer’s copy', async () => {
    const f = await parted();
    const copy = await copyOf(f.asha);
    const text = JSON.stringify(copy);
    for (const value of [f.words.message, f.words.qualification.discomConsumerNo]) {
      expect(text, value).not.toContain(value);
    }
    expect(copy.leads).toHaveLength(1);
    expect(text).toContain(f.own);
  });

  it('is asked about at the erasure of either', async () => {
    const f = await parted();
    expect(await asked(await inHand('erasure', contact(f.asha)))).toEqual([
      'lead: Farmer Pumps',
      `note: ${f.words.message}`,
    ]);
    const requestId = await inHand('erasure', contact(f.bhanu));
    // Hers, whoever asked on it: at his, only what stands on it since he did.
    expect(await asked(requestId)).toEqual(['answers: Farmer Pumps', `note: ${f.words.message}`]);
    expect((await itemsOf(requestId)).find((i) => i.kind === 'answers')?.enquiry).toEqual({
      theirs: false,
      names: f.ashaName,
      asked: [
        {
          how: 'asked',
          name: f.bhanuName,
          phoneLast4: f.bhanuPhone.slice(-4),
          at: expect.any(String) as string,
        },
      ],
    });
    for (const item of await itemsOf(requestId)) {
      await choose(requestId, item, 'erase');
    }
    await eraseNow(requestId);
    // Gone from the audit trail of her customer too, which he is not on.
    expect(
      await placesOf([f.words.message, f.words.qualification.discomConsumerNo, f.bhanuPhone]),
    ).toEqual([]);
    expect(await leadState(f.lead)).toEqual({ erased: false, person: f.asha });
    expect(await placesOf([f.own])).toContain('activities.body');
  });
});

describe('the audit row of an enquiry typed in (crm.enquiry.take)', () => {
  const rowsOf = (lead: string) =>
    asMigrator(
      (m) => m<{ command: string; input: Record<string, unknown> }[]>`
        select x.command, x.input_json as input from audit_logs y
          join audit_logs x on x.request_id = y.request_id and x.created_at = y.created_at
         where y.aggregate_type = 'opportunity' and y.aggregate_id = ${lead} and y.command = 'crm.lead.create'
         order by x.command`,
    );
  async function walkIn() {
    const person = { name: nameOf('Vikas'), phone: number() };
    const taken = await run<{ id: string; contact: { id: string } }>(exec, takeEnquiry, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: person,
      account: { type: 'farm', name: `${person.name} farm` },
      site: { type: 'borewell', village: `Vill ${testTag(9)}` },
    });
    return { ...person, lead: taken.id, person: taken.contact.id };
  }

  it('keeps neither the name nor the number, so the erasure leaves neither', async () => {
    const w = await walkIn();
    const [own, take] = (await rowsOf(w.lead)).reverse();
    expect(take?.command).toBe('crm.enquiry.take');
    expect(take?.input).toMatchObject({
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      accountType: 'farm',
    });
    const kept = JSON.stringify(take?.input);
    for (const value of [w.name, w.phone.slice(-4), 'Vill ']) expect(kept).not.toContain(value);
    expect(own?.command).toBe('crm.lead.create');
    await erase(contact(w.person), 'erase');
    expect(await placesOf([w.name])).toEqual([]);
  });

  it('written before, with both, goes with the lead it made', async () => {
    const w = await walkIn();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update audit_logs x set input_json = x.input_json || ${tx.json({ contact: { name: w.name } })}
                  from audit_logs y
                 where x.command = 'crm.enquiry.take' and x.request_id = y.request_id and x.created_at = y.created_at
                   and y.aggregate_id = ${w.lead}`;
      }),
    );
    expect(await placesOf([w.name])).toContain('audit_logs.input_json');
    await erase(contact(w.person), 'erase');
    expect(await placesOf([w.name])).toEqual([]);
  });
});
