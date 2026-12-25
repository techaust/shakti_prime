import {
  newId,
  type LeadPeopleDto,
  type LeadPersonSeen,
  type LeadPersonSetDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  tierId,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addNote } from '../../src/commands/crm/customer';
import { setLeadPerson } from '../../src/commands/crm/set-lead-person';
import { listTimeline } from '../../src/queries/crm/customers';
import { leadPeople } from '../../src/queries/crm/lead-person';
import { loadCallLead } from '../../src/queries/calls/call-queue';
import { heldCommand, meets } from '../held-command';
import { choose, eraseNow, erasureExecutive, inHand, itemsOf, placesOf } from './erasure-support';
import {
  arrives,
  auditOf,
  ENTITY,
  forKnown,
  known,
  nameOf,
  number,
  personOf,
  reasonOf,
  run,
  said,
} from './lead-person-support';

/**
 * `crm.lead.person.set` (docs/runs/phase7/fu-lead-asker.md, the people's side, P9): who asked on a
 * lead, said by whoever may work it: one of the customer's people, with a number when they have
 * none, or a new one, and why. A message still on its way to another number is not sent. Every
 * name, number and word here is made up.
 */

let caller: Principal;
let colleague: Principal;
let elsewhere: Principal;
let exec: Principal;

beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY]);
  colleague = await createTestPrincipal('tele_caller_cc', [ENTITY]);
  elsewhere = await createTestPrincipal('tele_caller_cc', [2]);
  exec = await erasureExecutive();
});
afterAll(closeDb);
vi.setConfig({ testTimeout: 90_000 });

const WHY = 'She said so on the phone';
const ref = (opportunityId: string) => ({ entityId: ENTITY, opportunityId });
/** Whom the question names as it opens. */
async function shownOn(lead: string): Promise<LeadPersonSeen> {
  const [askedBy] = await asMigrator(
    (m) => m<{ id: string; name: string }[]>`
      select c.id, c.name from opportunities o join contacts c on c.id = o.contact_id where o.id = ${lead}`,
  );
  return { askedBy: askedBy ?? null };
}
async function set(
  lead: string,
  person: Record<string, unknown>,
  who = caller,
  reason = WHY,
  seen?: LeadPersonSeen,
): Promise<LeadPersonSetDto> {
  const input = { ...ref(lead), person, reason, seen: seen ?? (await shownOn(lead)) };
  return run<LeadPersonSetDto>(who, setLeadPerson, input);
}
const named = (contactId: string | undefined, phone?: string) => ({
  kind: 'known',
  contactId: contactId ?? '',
  ...(phone === undefined ? {} : { phone }),
});
const fresh = (name: string, phone?: string) => ({
  kind: 'new',
  name,
  role: 'family',
  ...(phone === undefined ? {} : { phone }),
});

/** A father and his son on one customer, and the father's lead, which `caller` works. */
async function family(owner: Principal = caller) {
  const [father, son] = [
    { name: nameOf('Hariram'), phone: number() },
    { name: nameOf('Mukesh'), phone: number() },
  ];
  const k = await known([father, son]);
  const lead = (await forKnown(k.account, { contactId: k.people[0] })).id;
  await asMigrator((m) => m`update opportunities set owner_id = ${owner.id} where id = ${lead}`);
  return {
    account: k.account,
    lead,
    father: { ...father, id: k.people[0] ?? '' },
    son: { ...son, id: k.people[1] ?? '' },
  };
}
const bar = (lead: string, who = caller) => asPrincipal(who, (ctx) => loadCallLead(ctx, ref(lead)));
const phonesOf = (person: string) =>
  asMigrator(
    (m) => m<{ e164: string; is_primary: boolean; is_dnd: boolean }[]>`
      select e164, is_primary, is_dnd from contact_phones where contact_id = ${person}`,
  );

describe('who asked, said by whoever works the lead', () => {
  it('is another of the customer’s people from then on, with who it was before and why', async () => {
    const f = await family();
    expect((await bar(f.lead)).askedBy).toEqual({ id: f.father.id, name: f.father.name });
    expect(await set(f.lead, named(f.son.id))).toEqual({
      ...ref(f.lead),
      contactId: f.son.id,
      notSent: 0,
    });
    expect(await bar(f.lead)).toMatchObject({
      askedBy: { id: f.son.id, name: f.son.name },
      phoneLast4: f.son.phone.slice(-4),
      canSayWhoAsked: true,
    });
    expect(await said(f.lead, 'person_set')).toEqual([
      {
        contactId: f.son.id,
        personBefore: f.father.id,
        personAdded: false,
        numberAdded: false,
        notSent: 0,
      },
    ]);
    // The reason stands on its entry in the history, not as a note of its own.
    const { items } = await asPrincipal(caller, (ctx) => listTimeline(ctx, ref(f.lead)));
    expect(items.find((i) => i.type === 'person_set')?.payload).toMatchObject({
      askedByName: f.son.name,
      reasonGiven: WHY,
    });
    expect(items.filter((i) => i.type === 'note')).toEqual([]);
  });

  it('is a new person of the customer, with the number they call from', async () => {
    const f = await family();
    const [name, phone] = [nameOf('Vikas'), number()];
    const { contactId } = await set(f.lead, fresh(name, phone));
    expect(await personOf(f.lead)).toBe(contactId);
    expect(await phonesOf(contactId)).toEqual([{ e164: phone, is_primary: true, is_dnd: false }]);
    const { people } = await asPrincipal(caller, (ctx) => leadPeople(ctx, ref(f.lead)));
    expect(people).toContainEqual({
      id: contactId,
      name,
      role: 'family',
      phoneLast4: phone.slice(-4),
    });
    // The audit row holds ids alone: an erasure could not find a name, a number or a reason there.
    const row = await auditOf(f.lead, 'crm.lead.person.set');
    expect(row.after).toMatchObject({ contactId, personAdded: true, numberAdded: true });
    for (const value of [name, phone, phone.slice(-4), WHY]) {
      expect(JSON.stringify(row), value).not.toContain(value);
    }
  });

  it('gives a person without a number theirs, and never a second one', async () => {
    const f = await family();
    const added = await set(f.lead, fresh(nameOf('Vikas')));
    expect((await bar(f.lead)).phoneLast4).toBeNull();
    const phone = number();
    await set(f.lead, named(added.contactId, phone));
    expect((await bar(f.lead)).phoneLast4).toBe(phone.slice(-4));
    expect(await reasonOf(set(f.lead, named(added.contactId, number())))).toBe(
      'lead_person_has_number',
    );
    expect(await phonesOf(added.contactId)).toHaveLength(1);
  });

  it('keeps a number on the do-not-disturb list there, whoever has it', async () => {
    const f = await family();
    await asMigrator(
      (m) => m`update contact_phones set is_dnd = true, dnd_checked_at = now()
                where contact_id = ${f.father.id}`,
    );
    const { contactId } = await set(f.lead, fresh(nameOf('Vikas'), f.father.phone));
    expect(await phonesOf(contactId)).toMatchObject([{ e164: f.father.phone, is_dnd: true }]);
  });

  it('refuses a stranger, a name the customer has and a colleague’s customer’s number', async () => {
    const f = await family();
    const stranger = await known([{ name: nameOf('Suresh'), phone: number() }]);
    expect(await reasonOf(set(f.lead, named(stranger.people[0])))).toBe('contact_missing');
    expect(await reasonOf(set(f.lead, named(newId())))).toBe('contact_missing');
    expect(await reasonOf(set(f.lead, fresh(` ${f.son.name.toUpperCase()} `)))).toBe(
      'lead_person_known',
    );
    const theirs = number();
    const held = await known([{ name: nameOf('Kiran'), phone: theirs }]);
    await asMigrator(
      (m) => m`update account_entities set owner_id = ${colleague.id}
                where account_id = ${held.account}`,
    );
    expect(await reasonOf(set(f.lead, fresh(nameOf('Vikas'), theirs)))).toBe(
      'lead_person_number_held',
    );
    expect(await personOf(f.lead)).toBe(f.father.id);
    expect(await said(f.lead, 'person_set')).toEqual([]);
  });

  it('is for their own lead, though a colleague looks after its customer', async () => {
    const f = await family();
    await asMigrator(
      (m) =>
        m`update account_entities set owner_id = ${colleague.id} where account_id = ${f.account}`,
    );
    const { contactId } = await set(f.lead, fresh(nameOf('Vikas'), number()));
    expect(await personOf(f.lead)).toBe(contactId);
  });

  it('is refused on a colleague’s lead, in another company, for an agent and without a reason', async () => {
    const f = await family(colleague);
    await expect(set(f.lead, named(f.son.id))).rejects.toMatchObject({ code: 'not_found' });
    await expect(set(f.lead, named(f.son.id), elsewhere)).rejects.toMatchObject({
      code: 'forbidden',
    });
    const agent = principalFor('agent:copilot', [ENTITY]);
    await expect(set(f.lead, named(f.son.id), agent)).rejects.toMatchObject({ code: 'forbidden' });
    const reader: Principal = {
      ...colleague,
      permissions: colleague.permissions.filter((g) => g.key !== 'crm.lead.write'),
    };
    await expect(set(f.lead, named(f.son.id), reader)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(set(f.lead, named(f.son.id), colleague, ' ')).rejects.toMatchObject({
      code: 'validation_failed',
    });
    expect(await personOf(f.lead)).toBe(f.father.id);
    expect((await bar(f.lead, colleague)).canSayWhoAsked).toBe(true);
  });

  it('replaces nobody but the one the question named', async () => {
    const f = await family();
    const shown = await shownOn(f.lead);
    const phone = number();
    const { contactId } = await set(f.lead, fresh(nameOf('Vikas'), phone));
    const now = await shownOn(f.lead);
    const late = await set(f.lead, named(f.son.id), caller, WHY, shown).catch(
      (error: unknown) => error,
    );
    expect(late).toMatchObject({
      details: {
        reason: 'changed_since_read',
        asRead: { changed: ['askedBy'], by: null, at: null, now },
      },
    });
    expect(await personOf(f.lead)).toBe(contactId);
    await set(f.lead, named(f.son.id), caller, WHY, now);
    expect(await personOf(f.lead)).toBe(f.son.id);
  });

  it('adds one person when two say the same new name at once, on two leads of the customer', async () => {
    const f = await family();
    const more = { contactId: f.father.id, pipelineKey: 'residential_rooftop' };
    const other = (await forKnown(f.account, more)).id;
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${caller.id} where id = ${other}`,
    );
    const name = nameOf('Vikas');
    const seen = await shownOn(f.lead);
    const saying = await heldCommand(caller, setLeadPerson, {
      ...ref(f.lead),
      person: fresh(name),
      reason: WHY,
      seen,
    });
    const met = await meets(saying, () => set(other, fresh(name), caller, WHY, seen));
    expect(met).toMatchObject({ waited: true, refused: 'lead_person_known' });
    const { people } = await asPrincipal(caller, (ctx) => leadPeople(ctx, ref(f.lead)));
    expect(people.filter((person) => person.name === name)).toHaveLength(1);
  });

  it('answers an enquiry nobody could name, which is then no longer told as another’s', async () => {
    const f = await family();
    const given = nameOf('Vikas');
    await arrives('website', { name: given, phone: f.father.phone });
    expect((await bar(f.lead)).anotherAsked).toEqual({ name: given });
    // The name it gave stands on the enquiry, not as a note of its own.
    const { items } = await asPrincipal(caller, (ctx) => listTimeline(ctx, ref(f.lead)));
    expect(items.find((i) => i.type === 'enquiry_repeated')?.payload).toMatchObject({
      asker: 'other',
      nameGiven: given,
    });
    expect(items.filter((i) => i.type === 'note')).toEqual([]);
    // An ordinary note stays one.
    await run(caller, addNote, { ...ref(f.lead), accountId: f.account, body: 'Call after noon' });
    const { items: noted } = await asPrincipal(caller, (ctx) => listTimeline(ctx, ref(f.lead)));
    expect(noted.filter((i) => i.type === 'note').map((i) => i.body)).toEqual(['Call after noon']);
    await set(f.lead, fresh(given, number()));
    expect((await bar(f.lead)).anotherAsked).toBeNull();
  });
});

describe('the people a lead can name', () => {
  const read = (who: Principal, lead: string): Promise<LeadPeopleDto> =>
    asPrincipal(who, (ctx) => leadPeople(ctx, ref(lead)));

  it('are its customer’s, the Owner first, never one whose details are gone', async () => {
    const f = await family();
    expect(await read(caller, f.lead)).toEqual({
      contactId: f.father.id,
      people: [
        {
          id: f.father.id,
          name: f.father.name,
          role: 'owner',
          phoneLast4: f.father.phone.slice(-4),
        },
        { id: f.son.id, name: f.son.name, role: 'family', phoneLast4: f.son.phone.slice(-4) },
      ],
    });
    await asMigrator((m) => m`update contacts set name = '' where id = ${f.son.id}`);
    expect((await read(caller, f.lead)).people).toHaveLength(1);
  });

  it('are for whoever reads the lead, in its company', async () => {
    const f = await family();
    expect(await reasonOf(read(colleague, f.lead))).toBe('lead_missing');
    await expect(read(elsewhere, f.lead)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(read(principalFor('agent:copilot', [ENTITY]), f.lead)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('a message on its way when another is named', () => {
  /** An order of the lead, and one message about it to this number, as far as it got. */
  async function onItsWay(
    f: Awaited<ReturnType<typeof family>>,
    to: string,
    attempted = false,
  ): Promise<string> {
    const { channelId } = await whatsappChannel(ENTITY);
    const id = { order: newId(), thread: newId(), message: newId() };
    const waId = to.slice(1);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, opportunity_id, quote_id, account_type,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${id.order}, ${ENTITY}, ${`SP/SO/2098-99/${id.order.slice(-8)}`}, '2098-99', ${f.account}, ${f.lead},
                  ${newId()}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                  ${exec.id}, ${exec.id})`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, last_inbound_at, created_by)
          values (${id.thread}, ${ENTITY}, ${channelId}, ${waId}, ${f.account}, now(), ${exec.id})`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name, status,
                   status_at, sent_by, send_attempted_at)
          values (${id.message}, ${ENTITY}, ${id.thread}, 'outbound', 'template', 'set_person', 'queued', now(),
                  ${exec.id}, ${attempted ? new Date() : null})`;
        await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id, thread_id,
                   message_id, outcome, created_by)
          values (${newId()}, ${ENTITY}, 'order_confirmed', 'sales_order', ${id.order}, ${id.thread}, ${id.message},
                  'queued', ${exec.id})`;
      }),
    );
    return id.message;
  }
  const messageOf = async (id: string) =>
    (
      await asMigrator(
        (m) => m<{ status: string; refusal: string | null }[]>`
          select status, refusal from whatsapp_messages where id = ${id}`,
      )
    )[0];

  it('is not sent to the person before, and whoever says so is told', async () => {
    const f = await family();
    const before = await onItsWay(f, f.father.phone);
    const [others, other] = [await family(), await family()];
    const another = await onItsWay(others, others.father.phone);
    const gone = await onItsWay(other, other.father.phone, true);
    expect((await set(f.lead, named(f.son.id))).notSent).toBe(1);
    expect(await messageOf(before)).toEqual({ status: 'refused', refusal: 'person_changed' });
    // Another lead's stands, and one already handed to WhatsApp cannot be called back.
    expect(await messageOf(another)).toEqual({ status: 'queued', refusal: null });
    expect((await set(other.lead, named(other.son.id))).notSent).toBe(0);
    expect(await messageOf(gone)).toEqual({ status: 'queued', refusal: null });
  });

  it('stands when it goes to the number of the one named, or the same one is named again', async () => {
    const f = await family();
    const theirs = await onItsWay(f, f.son.phone);
    expect((await set(f.lead, named(f.son.id))).notSent).toBe(0);
    expect((await set(f.lead, named(f.son.id))).notSent).toBe(0);
    expect(await messageOf(theirs)).toEqual({ status: 'queued', refusal: null });
  });
});

describe('the rights of the person named before and the one named now', () => {
  it('asks about what is written on the lead at the erasure of either, and forgets the reason with it', async () => {
    const f = await family();
    const why = `His brother pays ${nameOf('for')}`;
    await set(f.lead, named(f.son.id), caller, why);
    for (const person of [f.father.id, f.son.id]) {
      const requestId = await inHand('erasure', { kind: 'contact', id: person });
      const items = await itemsOf(requestId);
      // It is the son's now, so at his father's erasure only what was written on it is asked about.
      const lead = items.find((i) => i.kind === 'lead' && i.recordId === f.lead);
      if (person === f.father.id) expect(lead).toBeUndefined();
      else {
        expect(lead?.enquiry).toMatchObject({
          theirs: true,
          names: f.son.name,
          asked: [{ how: 'before', name: f.father.name, phoneLast4: f.father.phone.slice(-4) }],
        });
      }
      expect(items.map((i) => i.text)).toContain(why);
      if (person !== f.son.id) continue;
      for (const item of items) await choose(requestId, item, 'erase');
      await eraseNow(requestId);
      expect(await placesOf([why])).toEqual([]);
    }
  });
});
