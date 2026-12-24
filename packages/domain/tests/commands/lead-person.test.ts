import { newId, UNNAMED_CUSTOMER_NAMES } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  arrives,
  auditOf,
  forKnown,
  known,
  namesGiven,
  nameOf,
  number,
  personOf,
  reasonOf,
  said,
  typed,
} from './lead-person-support';

/**
 * Who a lead of a customer the group knows names (docs/runs/phase7/fu-lead-asker.md, point 2): the
 * one named, else the only one it can be, else nobody. Never by the order of the records, nor
 * because somebody is the Owner. The Owner stands first and is the oldest record in every case
 * here, so a guess by either would name them.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

/** The people the consents of a customer's people are on, newest text first. */
async function consentOn(people: readonly string[], textVersion: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`
      select contact_id as id from consents
       where contact_id = any (${[...people]}::uuid[]) and text_version = ${textVersion}`,
  );
  return rows.map((r) => r.id);
}

const FORMS = ['website', 'meta_ads', 'google_ads'] as const;
const BY_NUMBER = ['whatsapp', 'ivr', 'missed_call'] as const;
/** Another segment than the lead a case has already, so the enquiry makes a lead of its own. */
const ROOFTOP = { pipelineKey: 'residential_rooftop' };
const consent = (textVersion: string) => ({
  channels: ['call'],
  purpose: 'service',
  textVersion,
  givenAt: new Date().toISOString(),
});

describe('the lead form, for a customer the group knows', () => {
  const formConsent = {
    channel: 'whatsapp',
    purpose: 'service',
    source: 'walk_in_form',
    textVersion: 'v1',
  };

  it('names the only person they have', async () => {
    const k = await known([{ name: nameOf('Ramesh'), phone: number() }]);
    const made = await forKnown(k.account);
    expect(await personOf(made.id)).toBe(k.people[0]);
    expect((await auditOf(made.id, 'crm.lead.create')).after.contactId).toBe(k.people[0]);
  });

  it('names nobody when they have several and none is named, and the consent goes to the Owner', async () => {
    const k = await known([
      { name: nameOf('Ramesh'), phone: number() },
      { name: nameOf('Sita'), phone: number() },
    ]);
    const made = await forKnown(k.account, { consent: formConsent });
    expect(await personOf(made.id)).toBeNull();
    expect((await auditOf(made.id, 'crm.lead.create')).after.contactId).toBeNull();
    expect(await consentOn(k.people, 'v1')).toEqual([k.people[0]]);
    // The answer shows the Owner, as it did.
    expect(made.contact?.id).toBe(k.people[0]);
  });

  it('names the one who is named, with their consent and in the answer', async () => {
    const [ramesh, sita] = [nameOf('Ramesh'), nameOf('Sita')];
    const hers = number();
    const k = await known([
      { name: ramesh, phone: number() },
      { name: sita, phone: hers },
    ]);
    const made = await forKnown(k.account, { contactId: k.people[1], consent: formConsent });
    expect(await personOf(made.id)).toBe(k.people[1]);
    expect(await consentOn(k.people, 'v1')).toEqual([k.people[1]]);
    expect(made.contact).toEqual({ id: k.people[1], name: sita, phone: hers });
    const row = await auditOf(made.id, 'crm.lead.create');
    expect(row.after.contactId).toBe(k.people[1]);
    expect(row.input.contactId).toBe(k.people[1]);
    // Ids alone: no name and no number of either person.
    for (const value of [ramesh, sita, hers.slice(-10)]) {
      expect(JSON.stringify(row)).not.toContain(value);
    }
  });

  it('counts one person typed in twice as one, and a namesake on another number as another', async () => {
    const [name, phone] = [nameOf('Ramesh'), number()];
    const twice = await known([
      { name, phone },
      { name: ` ${name.toUpperCase()} `, phone },
    ]);
    expect(twice.people).toContain(await personOf((await forKnown(twice.account)).id));
    const namesakes = await known([
      { name, phone: number() },
      { name, phone: number() },
    ]);
    expect(await personOf((await forKnown(namesakes.account)).id)).toBeNull();
    // Two people of one customer on one phone, whose names differ in Hindi letters alone.
    const family = number();
    const brothers = await known([
      { name: 'राम Kumar', phone: family },
      { name: 'श्याम Kumar', phone: family },
    ]);
    expect(await personOf((await forKnown(brothers.account)).id)).toBeNull();
  });

  it('counts a person whose details were removed as nobody, and lets no one name them', async () => {
    const k = await known([
      { name: nameOf('Ramesh'), phone: number() },
      { name: nameOf('Sita'), phone: number() },
    ]);
    await asMigrator(
      (m) => m`update contacts set name = '', archived_at = now() where id = ${k.people[1] ?? ''}`,
    );
    expect(await personOf((await forKnown(k.account)).id)).toBe(k.people[0]);
    expect(await reasonOf(forKnown(k.account, { ...ROOFTOP, contactId: k.people[1] }))).toBe(
      'contact_missing',
    );
  });

  it('refuses a stranger as it refuses no one at all, and a person with no customer named', async () => {
    const k = await known([{ name: nameOf('Ramesh'), phone: number() }]);
    const stranger = await known([{ name: nameOf('Mohan'), phone: number() }]);
    const elsewhere = await known([{ name: nameOf('Gita'), phone: number() }], { entityId: 2 });
    for (const contactId of [stranger.people[0], elsewhere.people[0], newId()]) {
      const refused = (await forKnown(k.account, { contactId }).then(
        () => undefined,
        (e: unknown) => e,
      )) as { code: string; message: string; details: Record<string, unknown> };
      expect({
        code: refused.code,
        details: refused.details,
        message: refused.message.replace(contactId ?? '', 'X'),
      }).toEqual({
        code: 'not_found',
        details: { reason: 'contact_missing' },
        message: 'contact X is not visible',
      });
    }
    // Nor does the answer tell a caller of another company anything.
    const other = await createTestPrincipal('general_manager', [2]);
    expect(await reasonOf(forKnown(newId(), { entityId: 2, contactId: k.people[0] }, other))).toBe(
      'account_missing',
    );
    await expect(
      typed({ name: nameOf('Mohan'), phone: number() }, { contactId: k.people[0] }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('an integration, for a number the group knows', () => {
  describe.each(FORMS)('%s, a form with a name', (channel) => {
    it('names the one who has the number, when the name is theirs', async () => {
      const [name, phone] = [nameOf('Ramesh Kumar'), number()];
      const k = await known([{ name, phone }]);
      const out = await arrives(channel, { name: `  ${name.toUpperCase()}.`, phone });
      expect(out.accountId).toBe(k.account);
      expect(await personOf(out.leadId)).toBe(k.people[0]);
      expect((await auditOf(out.leadId, 'crm.lead.ingest')).after.contactId).toBe(k.people[0]);
    });

    it('names nobody when the name is somebody else’s: a son writes from his father’s phone', async () => {
      const phone = number();
      const k = await known([{ name: nameOf('Father'), phone }]);
      const text = `son-${newId().slice(-12)}`;
      const out = await arrives(
        channel,
        { name: nameOf('Son'), phone },
        { consent: consent(text) },
      );
      expect(out.accountId).toBe(k.account);
      expect(await personOf(out.leadId)).toBeNull();
      expect((await auditOf(out.leadId, 'crm.lead.ingest')).after.contactId).toBeNull();
      // The consent stays where it goes today.
      expect(await consentOn(k.people, text)).toEqual([k.people[0]]);
    });

    it('names the one with no name yet, which no name contradicts', async () => {
      const phone = number();
      const k = await known([{ name: UNNAMED_CUSTOMER_NAMES.whatsapp, phone }]);
      const out = await arrives(channel, { name: nameOf('Suresh'), phone });
      expect(await personOf(out.leadId)).toBe(k.people[0]);
    });

    it('names in a family the one whose name it gives, with their consent, and nobody for another name', async () => {
      const phone = number();
      const [ramesh, sita] = [nameOf('Ramesh'), nameOf('Sita')];
      const k = await known([
        { name: ramesh, phone },
        { name: sita, phone },
      ]);
      const text = `sita-${newId().slice(-12)}`;
      const hers = await arrives(channel, { name: sita, phone }, { consent: consent(text) });
      expect(await personOf(hers.leadId)).toBe(k.people[1]);
      expect(await consentOn(k.people, text)).toEqual([k.people[1]]);
      const strangers = await arrives(channel, { name: nameOf('Mohan'), phone }, ROOFTOP);
      expect(strangers.accountId).toBe(k.account);
      expect(await personOf(strangers.leadId)).toBeNull();
      // Beside one with no name yet, a third name may be that one's or a third person's.
      const mixed = number();
      await known([
        { name: ramesh, phone: mixed },
        { name: UNNAMED_CUSTOMER_NAMES.missed_call, phone: mixed },
      ]);
      expect(
        await personOf((await arrives(channel, { name: nameOf('Mohan'), phone: mixed })).leadId),
      ).toBeNull();
    });

    it('takes a name with no letter in it for none', async () => {
      const phone = number();
      const k = await known([{ name: nameOf('Ramesh'), phone }]);
      expect(await personOf((await arrives(channel, { name: '...', phone })).leadId)).toBe(
        k.people[0],
      );
      const family = number();
      await known([
        { name: '...', phone: family },
        { name: nameOf('Sita'), phone: family },
      ]);
      expect(
        await personOf((await arrives(channel, { name: '-', phone: family })).leadId),
      ).toBeNull();
    });
  });

  describe.each(BY_NUMBER)('%s, by the number', (channel) => {
    // A WhatsApp profile name is a nickname, so it says nothing; a call brings none.
    const from = (phone: string) =>
      channel === 'whatsapp' ? { name: nameOf('Papa'), phone } : { phone };

    it('names the one who has it', async () => {
      const phone = number();
      const k = await known([{ name: nameOf('Ramesh'), phone }]);
      const out = await arrives(channel, from(phone));
      expect(out.accountId).toBe(k.account);
      expect(await personOf(out.leadId)).toBe(k.people[0]);
    });

    it('names one person typed in twice, and nobody of a family on one phone', async () => {
      const [name, phone] = [nameOf('Ramesh'), number()];
      const twice = await known([
        { name, phone },
        { name: name.toLowerCase(), phone },
      ]);
      expect(twice.people).toContain(await personOf((await arrives(channel, from(phone))).leadId));
      const family = number();
      await known([
        { name: nameOf('Ramesh'), phone: family },
        { name: nameOf('Sita'), phone: family },
      ]);
      expect(await personOf((await arrives(channel, from(family))).leadId)).toBeNull();
    });

    it('names nobody when somebody of another customer has the number too', async () => {
      const phone = number();
      const k = await known([{ name: nameOf('Ramesh'), phone }]);
      await known([{ name: nameOf('Gita'), phone }], { entityId: 2 });
      const out = await arrives(channel, from(phone));
      expect(out.accountId).toBe(k.account);
      expect(await personOf(out.leadId)).toBeNull();
    });
  });

  it('tells one of the customer by the name a form gives, though another customer has the number', async () => {
    const [name, phone] = [nameOf('Ramesh'), number()];
    const k = await known([{ name, phone }]);
    await known([{ name: nameOf('Gita'), phone }], { entityId: 2 });
    expect(await personOf((await arrives('website', { name, phone })).leadId)).toBe(k.people[0]);
  });

  it('counts nobody whose record is archived', async () => {
    const phone = number();
    const k = await known([
      { name: nameOf('Ramesh'), phone },
      { name: nameOf('Sita'), phone },
    ]);
    await asMigrator(
      (m) => m`update contacts set archived_at = now() where id = ${k.people[1] ?? ''}`,
    );
    expect(await personOf((await arrives('missed_call', { phone })).leadId)).toBe(k.people[0]);
  });
});

describe('a repeat enquiry', () => {
  it('typed in, leaves the lead its person and says in its entry who asked again, when known', async () => {
    const phone = number();
    const [ramesh, sita, farm] = [nameOf('Ramesh'), nameOf('Sita'), nameOf('Green Farm')];
    const k = await known(
      [
        { name: ramesh, phone },
        { name: sita, phone },
      ],
      { name: farm },
    );
    const lead = (await forKnown(k.account, { contactId: k.people[0] })).id;
    const text = {
      channel: 'call',
      purpose: 'service',
      source: 'verbal',
      textVersion: `again-${newId().slice(-12)}`,
    };
    const attached = async (work: Promise<{ id: string; outcome: string }>) => {
      expect(await work).toMatchObject({ id: lead, outcome: 'attached' });
    };
    await attached(typed({ name: ramesh, phone }));
    await attached(typed({ name: sita, phone }, { consent: text }));
    // By the customer's own name with the number: which of its people is not said.
    await attached(typed({ name: farm, phone }));
    await attached(forKnown(k.account, { contactId: k.people[1] }));
    await attached(forKnown(k.account));
    expect(await personOf(lead)).toBe(k.people[0]);
    expect((await said(lead, 'enquiry_repeated')).map((p) => p.contactId)).toEqual([
      k.people[0],
      k.people[1],
      undefined,
      k.people[1],
      undefined,
    ]);
    expect((await said(lead, 'enquiry_repeated')).map((p) => p.asker)).toEqual([
      undefined,
      undefined,
      'unknown',
      undefined,
      'unknown',
    ]);
    expect(await consentOn(k.people, text.textVersion)).toEqual([k.people[1]]);
    expect(await reasonOf(forKnown(k.account, { contactId: newId() }))).toBe('contact_missing');
  });

  it('by an integration does the same', async () => {
    const phone = number();
    const [ramesh, sita] = [nameOf('Ramesh'), nameOf('Sita')];
    const k = await known([
      { name: ramesh, phone },
      { name: sita, phone },
    ]);
    const lead = (await forKnown(k.account, { contactId: k.people[0] })).id;
    const text = `sita-${newId().slice(-12)}`;
    const stranger = nameOf('Mohan');
    for (const [channel, name, more] of [
      ['website', ramesh, {}],
      ['meta_ads', sita, { consent: consent(text) }],
      ['google_ads', stranger, {}],
      ['whatsapp', sita, {}],
      ['missed_call', undefined, {}],
    ] as const) {
      const out = await arrives(channel, { phone, ...(name === undefined ? {} : { name }) }, more);
      expect(out).toMatchObject({ leadId: lead, outcome: 'attached' });
    }
    expect(await personOf(lead)).toBe(k.people[0]);
    expect((await said(lead, 'enquiry_repeated')).map((p) => p.contactId)).toEqual([
      k.people[0],
      k.people[1],
      undefined,
      undefined,
      undefined,
    ]);
    expect(await consentOn(k.people, text)).toEqual([k.people[1]]);
    // The third name is nobody's of this number: the entry says so and the name is kept, as a note.
    // The chat and the call bring nothing of their own to the lead.
    expect((await said(lead, 'enquiry_repeated')).map((p) => p.asker)).toEqual([
      undefined,
      undefined,
      'other',
      undefined,
      undefined,
    ]);
    expect(await namesGiven(lead)).toEqual([stranger]);
  });

  it.each(FORMS)('%s, under a name nobody there has, says so and keeps the name', async (way) => {
    const phone = number();
    const [father, son] = [nameOf('Gopal'), nameOf('Vikas')];
    const k = await known([{ name: father, phone }]);
    const [held] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from contact_phones where contact_id = ${k.people[0] ?? ''}`,
    );
    const lead = (await forKnown(k.account)).id;
    const again = await arrives(way, { name: son, phone }, { message: 'For my own roof' });
    expect(again).toMatchObject({ leadId: lead, outcome: 'attached' });
    expect(await personOf(lead)).toBe(k.people[0]);
    expect(await said(lead, 'enquiry_repeated')).toMatchObject([
      { asker: 'other', askedOn: held?.id },
    ]);
    expect(await namesGiven(lead)).toEqual([son]);
    // The same of a lead made new, which names nobody.
    const made = await arrives(way, { name: son, phone }, ROOFTOP);
    expect(made.outcome).toBe('created');
    expect(await personOf(made.leadId)).toBeNull();
    expect(await said(made.leadId, 'lead_created')).toMatchObject([
      { asker: 'other', askedOn: held?.id },
    ]);
    expect(await namesGiven(made.leadId)).toEqual([son]);
    // Nor is the name anywhere but in that note, which an erasure or the time a note is kept takes.
    const [kept] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select (select count(*) from activities where payload_json::text like ${`%${son}%`})::int
             + (select count(*) from audit_logs where concat_ws(' ', input_json, before_json, after_json)
                                                         like ${`%${son}%`})::int
             + (select count(*) from outbox_events where payload_json::text like ${`%${son}%`})::int as n`,
    );
    expect(kept?.n).toBe(0);
  });

  it('that several with the number could have made says so when it brings something', async () => {
    const phone = number();
    const k = await known([
      { name: nameOf('Ramesh'), phone },
      { name: nameOf('Sita'), phone },
    ]);
    const lead = (await forKnown(k.account, { contactId: k.people[0] })).id;
    await arrives('whatsapp', { phone }, { message: 'What does a pump cost?' });
    expect(await said(lead, 'enquiry_repeated')).toMatchObject([{ asker: 'unknown' }]);
    expect(await namesGiven(lead)).toEqual([]);
    const made = await arrives('missed_call', { phone }, ROOFTOP);
    expect(await said(made.leadId, 'lead_created')).toMatchObject([{ asker: 'unknown' }]);
  });

  it('never fills a lead that names nobody', async () => {
    const [name, phone] = [nameOf('Ramesh'), number()];
    const k = await known([
      { name, phone },
      { name: nameOf('Sita'), phone: number() },
    ]);
    const lead = (await forKnown(k.account)).id;
    await typed({ name, phone });
    await arrives('website', { name, phone });
    expect(await personOf(lead)).toBeNull();
    expect((await said(lead, 'enquiry_repeated')).map((p) => p.contactId)).toEqual([
      k.people[0],
      k.people[0],
    ]);
  });
});
