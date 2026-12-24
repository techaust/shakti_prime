import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dialNumber, listCallQueue, loadCallLead } from '../../src/queries/calls/call-queue';
import { dialFacts } from '../../src/queries/calls/dial-plan';
import { PERSON_TO_ASK_FOR } from '../../src/queries/crm/lead-person';
import { listLeads } from '../../src/queries/crm/list-leads';
import { listTimeline } from '../../src/queries/crm/customers';
import { loadConvertingBoard } from '../../src/queries/crm/converting-board';
import { searchLeads } from '../../src/queries/crm/search-leads';
import {
  arrives,
  ENTITY,
  forKnown,
  known,
  nameOf,
  number,
  reasonOf,
  typed,
} from '../commands/lead-person-support';

// Whom to ask for on a lead (docs/runs/phase7/fu-lead-asker.md, point 5): the person it names, else
// the customer's Owner, and never a mix of the two: the name, the language, the last four digits,
// the number shown, the number dialled and the do-not-disturb mark are one person's everywhere.

/** Inside calling hours. */
const AT = new Date('2030-03-05T15:00:00+05:30');

let caller: Principal;
beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY]);
});
afterAll(closeDb);

interface Person {
  id: string;
  name: string;
  phone: string;
}

/** A father, who is the Owner, and his son, each with a number and a language of his own. */
async function family(): Promise<{ account: string; father: Person; son: Person }> {
  const father = { name: nameOf('Mohan'), phone: number() };
  const son = { name: nameOf('Ramesh'), phone: number() };
  const k = await known([father, son]);
  const [f = '', s = ''] = k.people;
  await asMigrator(async (m) => {
    await m`update contacts set preferred_language = 'hinglish' where id = ${f}`;
    await m`update contacts set preferred_language = 'en' where id = ${s}`;
  });
  return { account: k.account, father: { id: f, ...father }, son: { id: s, ...son } };
}

/** The caller works the lead. */
async function worked(id: string): Promise<string> {
  await asMigrator(
    (m) => m`update opportunities set owner_id = ${caller.id}, team_id = null where id = ${id}`,
  );
  return id;
}
const ref = (opportunityId: string) => ({ entityId: ENTITY, opportunityId });
const last4 = (phone: string) => phone.slice(-4);

/** What every place that chooses a person says of one lead. */
async function everywhere(id: string) {
  return asPrincipal(caller, async (ctx) => {
    const bar = await loadCallLead(ctx, ref(id));
    const queue = await listCallQueue(ctx, { limit: 100 }, AT);
    const list = await listLeads(ctx, { limit: 200 });
    const shown = await dialNumber(ctx, ref(id), AT);
    const planned = await dialFacts(ctx, ref(id));
    return {
      askedBy: bar.askedBy,
      name: bar.contactName,
      language: bar.language,
      barDigits: bar.phoneLast4,
      queueDigits: queue.items.find((q) => q.opportunityId === id)?.phoneLast4,
      listed: list.items.find((l) => l.id === id)?.contact,
      shown: shown.e164,
      planned: planned.phoneE164,
    };
  });
}

/** The same places, all speaking of one person. */
const allOf = (p: Person, language: string, asked: boolean) => ({
  askedBy: asked ? { id: p.id, name: p.name } : null,
  name: p.name,
  language,
  barDigits: last4(p.phone),
  queueDigits: last4(p.phone),
  listed: { id: p.id, name: p.name, phone: p.phone },
  shown: p.phone,
  planned: p.phone,
});

describe('whom to ask for on a lead', () => {
  it('is the person it names, everywhere the same, the Owner or not', async () => {
    const f = await family();
    const sons = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    expect(await everywhere(sons)).toEqual(allOf(f.son, 'en', true));
    await asMigrator(
      (m) => m`update opportunities set state = 'lost', archived_at = now() where id = ${sons}`,
    );
    const fathers = await worked((await forKnown(f.account, { contactId: f.father.id })).id);
    expect(await everywhere(fathers)).toEqual(allOf(f.father, 'hinglish', true));
  });

  it('is the Owner where it names nobody, and the caller is told that no one is known to have asked', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account)).id);
    expect(await everywhere(lead)).toEqual(allOf(f.father, 'hinglish', false));
  });

  it('is the one person of a customer of one', async () => {
    const person = { name: nameOf('Sita'), phone: number() };
    const made = await typed(person);
    const lead = await worked(made.id);
    expect(await everywhere(lead)).toEqual(
      allOf({ id: made.contact?.id ?? '', ...person }, 'hinglish', true),
    );
  });

  it('keeps the leads of two people of one customer apart on one page', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    // Another kind of work of the same customer, so it is a lead of its own.
    const other = await worked(
      (await forKnown(f.account, { contactId: f.father.id, pipelineKey: 'residential_rooftop' }))
        .id,
    );
    expect(other).not.toBe(lead);
    expect((await everywhere(lead)).listed?.id).toBe(f.son.id);
    expect((await everywhere(other)).listed?.id).toBe(f.father.id);
  });

  it('never gives the Owner’s number under the name of a person who has none', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    await asMigrator((m) => m`delete from contact_phones where contact_id = ${f.son.id}`);
    const bar = await asPrincipal(caller, (ctx) => loadCallLead(ctx, ref(lead)));
    expect(bar).toMatchObject({ contactName: f.son.name, phoneLast4: null });
    const missing = (ask: (ctx: Parameters<typeof dialFacts>[0]) => Promise<unknown>) =>
      reasonOf(asPrincipal(caller, ask));
    expect(await missing((ctx) => dialNumber(ctx, ref(lead), AT))).toBe('dial_number_missing');
    expect(await missing((ctx) => dialFacts(ctx, ref(lead)))).toBe('dial_number_missing');
    const list = await asPrincipal(caller, (ctx) => listLeads(ctx, { limit: 200 }));
    expect(list.items.find((l) => l.id === lead)?.contact).toEqual({
      id: f.son.id,
      name: f.son.name,
      phone: null,
    });
  });
});

describe('who asked, told on every list and beside the number', () => {
  /** What each list says of one lead, for one who works leads and calls. */
  const told = (id: string, search: string) =>
    asPrincipal(caller, async (ctx) => {
      const board = await loadConvertingBoard(ctx, {}, AT);
      const hits = await searchLeads(ctx, { q: search });
      const list = await listLeads(ctx, { limit: 200 });
      return {
        board: board.leads.find((l) => l.opportunityId === id)?.askedBy,
        action: board.actions.find((a) => a.opportunityId === id)?.askedBy,
        search: hits.find((h) => h.id === id)?.askedBy,
        listed: list.items.find((l) => l.id === id)?.contactAsked,
      };
    });
  const everyPlace = (askedBy: string | null) => ({
    board: askedBy,
    action: askedBy,
    search: askedBy,
    listed: askedBy !== null,
  });
  /** At Qualified with no size, so the board has something to do on it. */
  const qualified = (id: string) =>
    asMigrator(
      (m) => m`update opportunities o set stage_id = (
                 select ps.id from pipeline_stages ps
                  where ps.pipeline_id = o.pipeline_id and ps.key = 'qualified' and ps.archived_at is null)
                where o.id = ${id}`,
    );

  it('is the person’s name beside the customer’s, and nobody’s where the lead names none', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    const queued = async () => {
      const queue = await asPrincipal(caller, (ctx) => listCallQueue(ctx, { limit: 100 }, AT));
      return queue.items.find((q) => q.opportunityId === lead)?.askedBy;
    };
    const name = (person: string | null) =>
      asMigrator((m) => m`update opportunities set contact_id = ${person} where id = ${lead}`);
    // The queue holds it while it is new, the board from Qualified.
    expect(await queued()).toBe(f.son.name);
    await name(null);
    expect(await queued()).toBeNull();
    await qualified(lead);
    expect(await told(lead, f.father.name)).toEqual(everyPlace(null));
    await name(f.son.id);
    expect(await told(lead, f.father.name)).toEqual(everyPlace(f.son.name));
  });

  it('is another person on that number, with the name they gave while it is kept', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.father.id })).id);
    const bar = () => asPrincipal(caller, (ctx) => loadCallLead(ctx, ref(lead)));
    expect((await bar()).anotherAsked).toBeNull();
    const given = nameOf('Vikas');
    await arrives('website', { name: given, phone: f.father.phone });
    expect(await bar()).toMatchObject({
      askedBy: { name: f.father.name },
      anotherAsked: { name: given },
    });
    // As an erasure or the retention of notes leaves it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from activities where opportunity_id = ${lead} and type = 'note'`;
      }),
    );
    expect((await bar()).anotherAsked).toEqual({ name: null });
    // Once the father asks himself, his is the last word.
    await arrives('website', { name: f.father.name, phone: f.father.phone });
    expect((await bar()).anotherAsked).toBeNull();
  });

  it('is in the history of the lead, by the name the person has now', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.father.id })).id);
    await arrives('website', { name: f.son.name, phone: f.son.phone });
    const renamed = nameOf('Ramesh');
    await asMigrator((m) => m`update contacts set name = ${renamed} where id = ${f.son.id}`);
    const history = await asPrincipal(caller, (ctx) =>
      listTimeline(ctx, { entityId: ENTITY, opportunityId: lead }),
    );
    expect(history.items.find((i) => i.type === 'enquiry_repeated')?.payload.askedByName).toBe(
      renamed,
    );
  });
});

describe('the rules of calling, asked of the person the lead names', () => {
  const dnd = (person: string) =>
    asMigrator(
      (m) => m`update contact_phones set is_dnd = true, dnd_checked_at = now()
                where contact_id = ${person}`,
    );
  const listed = async (lead: string) => {
    const list = await asPrincipal(caller, (ctx) => listLeads(ctx, { limit: 200 }));
    return list.items.find((l) => l.id === lead);
  };
  const shown = (lead: string) =>
    reasonOf(asPrincipal(caller, (ctx) => dialNumber(ctx, ref(lead), AT)));
  /** A sales call: the lead came from an advertisement and no one agreed to be called. */
  const fromAnAdvertisement = (lead: string) =>
    asMigrator(
      (m) => m`update opportunities set source_id = (
                 select id from lead_sources where channel = 'meta_ads' order by id limit 1)
                where id = ${lead}`,
    );

  it('marks and refuses a number on the do-not-disturb list by that person alone', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    await fromAnAdvertisement(lead);
    await dnd(f.father.id);
    expect(await shown(lead)).toBeUndefined();
    expect((await listed(lead))?.phoneIsDnd).toBe(false);
    await dnd(f.son.id);
    expect(await shown(lead)).toBe('recipient_on_dnd');
    expect((await listed(lead))?.phoneIsDnd).toBe(true);
  });

  it('calls nobody of a customer where the person, or any other, took consent to calls back', async () => {
    for (const who of ['son', 'father'] as const) {
      const f = await family();
      const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
      await asMigrator(
        (m) => m`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                       given_at, withdrawn_at, created_by)
                 values (${newId()}, ${f[who].id}, 'call', 'service', 'verbal', 'asked', now() - interval '1 day',
                         now(), ${caller.id})`,
      );
      expect(await shown(lead)).toBe('call_consent_withdrawn');
      expect((await listed(lead))?.callConsentWithdrawn).toBe(true);
    }
  });
});

describe('the cost of asking', () => {
  it('finds the person by their key under the caller’s policies, never by reading everybody', async () => {
    const f = await family();
    const lead = await worked((await forKnown(f.account, { contactId: f.son.id })).id);
    const plan = await asPrincipal(caller, async ({ tx }) => {
      // On a table this small Postgres would read it whole; what counts is that it need not.
      await tx.execute(sql`set local enable_seqscan = off`);
      await tx.execute(sql`set local enable_bitmapscan = off`);
      const rows = (await tx.execute(sql`
        explain (costs off) select person.name, person_phone.e164 from opportunities o
        ${PERSON_TO_ASK_FOR} where o.id = ${lead}::uuid`)) as unknown as Record<string, string>[];
      return rows.map((r) => Object.values(r)[0]?.trim() ?? '');
    });
    const person = plan.findIndex((line) => line.includes('contacts_pkey on contacts person'));
    expect(plan[person + 1]).toMatch(/^Index Cond: \(id = CASE/);
  });
});
