import { newId, type Principal } from '@shakti/contracts';
import {
  AGENT_PRINCIPAL_SEED,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testPhone,
  testGstin,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/command/execute';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { addNote, updateAccount, updateContact, upsertSite } from '../../src/commands/crm/customer';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadAccount360 } from '../../src/queries/crm/customers';
import { asJustRead } from '../as-just-read';
import { expectHeldToPage } from '../held-to-page';
import { defineCommand } from '../../src/command/define-command';
import { CreateLeadInput } from '@shakti/contracts';
import { z } from 'zod';

// crm.account.update, crm.contact.update, crm.site.upsert and crm.note.add (docs/03-roadmap-appendix/phase1.md
// §6.5): the write rules of the shared customer (ADR 0008), an audit row of what changed and a
// timeline row in the page's company.

afterAll(closeDb);

let teamId: string;
let caller: Principal;
let colleague: Principal;

beforeAll(async () => {
  teamId = await createTestTeam(1, 'customer edit team');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId });
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId });
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, async (context) => {
    const read = await asJustRead(command.name, input);
    const done: unknown = await runCommand(command, { context, audit, outbox }, read);
    return done;
  });
}

const phone = (): string => testPhone();
const reason = (r: string) => ({ details: { reason: r } });

interface Customer {
  leadId: string;
  accountId: string;
  contactId: string;
  phone: string;
}

async function customerOf(owner: Principal): Promise<Customer> {
  const number = phone();
  const lead = (await run(owner, createLead, {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Edit customer', phone: number },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'Edit village' },
  })) as { id: string; account: { id: string }; contact: { id: string } };
  return {
    leadId: lead.id,
    accountId: lead.account.id,
    contactId: lead.contact.id,
    phone: `+91${number}`,
  };
}

async function lastAudit(command: string, aggregateId: string) {
  const [row] = await asMigrator(
    (m) => m<{ before_json: Record<string, unknown>; after_json: Record<string, unknown> }[]>`
      select before_json, after_json from audit_logs
       where command = ${command} and aggregate_id = ${aggregateId}
       order by created_at desc limit 1`,
  );
  return row;
}

async function timeline(accountId: string) {
  return asMigrator(
    (m) => m<
      {
        type: string;
        opportunity_id: string | null;
        payload_json: Record<string, unknown>;
        body: string | null;
      }[]
    >`select type, opportunity_id, payload_json, body from activities
       where account_id = ${accountId} order by created_at, id`,
  );
}

async function phonesOf(contactId: string) {
  return asMigrator(
    (m) => m<{ id: string; e164: string; is_primary: boolean }[]>`
      select id, e164, is_primary from contact_phones where contact_id = ${contactId}
       order by created_at, id`,
  );
}

describe('crm.account.update', () => {
  it('changes the name and GSTIN, records what changed and writes the timeline row', async () => {
    const k = await customerOf(caller);
    await run(caller, updateAccount, {
      entityId: 1,
      accountId: k.accountId,
      name: 'Ramesh Agro Farm',
      gstin: '08abcde1234f1z0',
      type: 'farm',
    });
    const [account] = await asMigrator(
      (m) => m<{ name: string; gstin: string }[]>`
        select name, gstin from accounts where id = ${k.accountId}`,
    );
    expect(account).toEqual({ name: 'Ramesh Agro Farm', gstin: '08ABCDE1234F1Z0' });
    const row = await lastAudit('crm.account.update', k.accountId);
    expect(row?.before_json).toEqual({ name: 'Edit customer', gstin: null });
    expect(Object.keys(row?.after_json ?? {}).sort()).toEqual(['gstin', 'name']);
    expect((await timeline(k.accountId)).at(-1)).toMatchObject({
      type: 'customer_updated',
      opportunity_id: null,
      payload_json: { changed: 'name,gstin' },
    });
  });

  it('refuses a GSTIN that is not one', async () => {
    const k = await customerOf(caller);
    await expect(
      run(caller, updateAccount, { entityId: 1, accountId: k.accountId, gstin: '08ABC' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('changes the name beside an older mistyped GSTIN, and checks one that is given', async () => {
    const k = await customerOf(caller);
    const older = '08ABCDE1243F1Z0';
    // As recorded before the last character of a GSTIN was checked.
    await asMigrator((m) => m`update accounts set gstin = ${older} where id = ${k.accountId}`);
    const change = { entityId: 1, accountId: k.accountId, name: 'Renamed farm' };
    await run(caller, updateAccount, change);
    const [account] = await asMigrator(
      (m) => m<{ name: string; gstin: string }[]>`
        select name, gstin from accounts where id = ${k.accountId}`,
    );
    expect(account).toEqual({ name: 'Renamed farm', gstin: older });
    await expect(
      run(caller, updateAccount, { ...change, gstin: '08ABCDE1324F1Z0' }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { issues: [{ path: 'gstin', message: 'gstin_invalid' }] },
    });
  });

  it('is refused without crm.account.write, and to an agent', async () => {
    const k = await customerOf(caller);
    const accounts = await createTestPrincipal('accounts', [1]);
    await expect(
      run(accounts, updateAccount, { entityId: 1, accountId: k.accountId, name: 'No access' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const seed = AGENT_PRINCIPAL_SEED.find((a) => a.roleKey === 'agent:chief');
    await expect(
      run(principalFor('agent:chief', [1], { id: seed?.id ?? '' }), updateAccount, {
        entityId: 1,
        accountId: k.accountId,
        name: 'No access',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is refused for a company outside the request', async () => {
    const k = await customerOf(caller);
    await expect(
      run(caller, updateAccount, { entityId: 2, accountId: k.accountId, name: 'Elsewhere' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('a customer read only through a lead is not the reader’s to change (0057)', async () => {
    const k = await customerOf(caller);
    // A lead of the colleague on the caller's customer: the colleague reads the customer.
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${newId()}, 1, ${k.accountId}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${colleague.id}, ${teamId}, ${caller.id})`,
    );
    await expect(
      run(colleague, updateAccount, { entityId: 1, accountId: k.accountId, name: 'Not mine' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const stranger = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(
      run(stranger, updateAccount, { entityId: 1, accountId: k.accountId, name: 'Not mine' }),
    ).rejects.toMatchObject(reason('account_missing'));
  });
});

describe('crm.contact.update', () => {
  it('adds a number, makes it the main one and takes the old one off', async () => {
    const typed = phone();
    const k = await customerOf(caller);
    const [old] = await phonesOf(k.contactId);
    await run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      preferredLanguage: 'en',
      // Typed as people type it: a trunk 0 and a space.
      addPhones: [{ phone: `0${typed.slice(0, 5)} ${typed.slice(5)}`, isWhatsapp: true }],
    });
    const two = await phonesOf(k.contactId);
    expect(two.map((p) => [p.e164, p.is_primary])).toEqual([
      [k.phone, true],
      [`+91${typed}`, false],
    ]);
    const added = two[1]?.id ?? '';
    await run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      primaryPhoneId: added,
      removePhoneIds: [old?.id ?? ''],
    });
    expect((await phonesOf(k.contactId)).map((p) => [p.e164, p.is_primary])).toEqual([
      [`+91${typed}`, true],
    ]);
    const row = await lastAudit('crm.contact.update', k.contactId);
    // Numbers keep only their last four digits in the audit trail.
    expect(JSON.stringify(row)).not.toContain(typed);
    expect(Object.keys(row?.after_json ?? {}).sort()).toEqual(['phones', 'primaryPhone']);
  });

  it('takes off a number a call from the screen dialled, and the call keeps no number (T3)', async () => {
    const k = await customerOf(caller);
    const [dialled] = await phonesOf(k.contactId);
    const callId = newId();
    // A provider call of the caller's on the lead, ended, naming the number it dialled.
    await asMigrator(
      (
        m,
      ) => m`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id,
                                          direction, series, purpose, status, started_at, ended_at)
               values (${callId}, 1, ${k.leadId}, ${dialled?.id ?? ''}, ${caller.id}, 'outbound',
                       '140', 'promotional', 'completed', now(), now())`,
    );
    await run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      addPhones: [{ phone: phone(), isWhatsapp: false }],
    });
    const added = (await phonesOf(k.contactId))[1]?.id ?? '';
    await run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      primaryPhoneId: added,
      removePhoneIds: [dialled?.id ?? ''],
    });
    expect((await phonesOf(k.contactId)).map((p) => p.id)).toEqual([added]);
    const [call] = await asMigrator(
      (m) => m<{ contact_phone_id: string | null; status: string }[]>`
        select contact_phone_id, status from provider_calls where id = ${callId}`,
    );
    expect(call).toEqual({ contact_phone_id: null, status: 'completed' });
  });

  it('keeps at least one number, and refuses a number already on the contact', async () => {
    const k = await customerOf(caller);
    const [only] = await phonesOf(k.contactId);
    await expect(
      run(caller, updateContact, {
        entityId: 1,
        accountId: k.accountId,
        contactId: k.contactId,
        removePhoneIds: [only?.id ?? ''],
      }),
    ).rejects.toMatchObject(reason('phone_last_one'));
    await expect(
      run(caller, updateContact, {
        entityId: 1,
        accountId: k.accountId,
        contactId: k.contactId,
        addPhones: [{ phone: k.phone }],
      }),
    ).rejects.toMatchObject(reason('phone_already_on_contact'));
  });

  it('when the main number goes, the oldest number left becomes the main one', async () => {
    const k = await customerOf(caller);
    const [first] = await phonesOf(k.contactId);
    const second = `+91${phone()}`;
    await run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      addPhones: [{ phone: second }],
      removePhoneIds: [first?.id ?? ''],
    });
    expect((await phonesOf(k.contactId)).map((p) => [p.e164, p.is_primary])).toEqual([
      [second, true],
    ]);
  });

  it('refuses a number or a contact of another customer', async () => {
    const k = await customerOf(caller);
    const other = await customerOf(caller);
    const [foreign] = await phonesOf(other.contactId);
    await expect(
      run(caller, updateContact, {
        entityId: 1,
        accountId: k.accountId,
        contactId: k.contactId,
        removePhoneIds: [foreign?.id ?? ''],
      }),
    ).rejects.toMatchObject(reason('phone_missing'));
    await expect(
      run(caller, updateContact, {
        entityId: 1,
        accountId: k.accountId,
        contactId: other.contactId,
        name: 'Wrong customer',
      }),
    ).rejects.toMatchObject(reason('contact_missing'));
  });
});

describe('crm.site.upsert', () => {
  it('adds a site and changes it, with its map point', async () => {
    const k = await customerOf(caller);
    const made = (await run(caller, upsertSite, {
      entityId: 1,
      accountId: k.accountId,
      type: 'rooftop',
      village: 'Sikar',
      district: 'Sikar',
      pin: '332001',
      stateCode: '08',
    })) as { siteId: string };
    await run(caller, upsertSite, {
      entityId: 1,
      accountId: k.accountId,
      siteId: made.siteId,
      type: 'rooftop',
      tehsil: 'Danta Ramgarh',
      location: { lat: 27.6094, lng: 75.1399 },
    });
    const [site] = await asMigrator(
      (m) => m<{ village: string; tehsil: string; lat: string; lng: string }[]>`
        select village, tehsil, lat, lng from customer_sites where id = ${made.siteId}`,
    );
    expect(site).toEqual({
      village: 'Sikar',
      tehsil: 'Danta Ramgarh',
      lat: '27.609400',
      lng: '75.139900',
    });
    const types = (await timeline(k.accountId)).map((r) => [r.type, r.payload_json.created]);
    expect(types.slice(-2)).toEqual([
      ['site_updated', true],
      ['site_updated', false],
    ]);
  });

  it('refuses a site of another customer', async () => {
    const k = await customerOf(caller);
    const other = await customerOf(caller);
    const otherSite = (await run(caller, upsertSite, {
      entityId: 1,
      accountId: other.accountId,
      type: 'borewell',
    })) as { siteId: string };
    await expect(
      run(caller, upsertSite, {
        entityId: 1,
        accountId: k.accountId,
        siteId: otherSite.siteId,
        type: 'borewell',
      }),
    ).rejects.toMatchObject(reason('site_missing'));
  });
});

describe('crm.contact.update: a number of a colleague’s customer', () => {
  const add = (k: Customer, number: string) =>
    run(caller, updateContact, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      addPhones: [{ phone: number }],
    });

  it('refuses a number that belongs to a customer a colleague looks after', async () => {
    const k = await customerOf(caller);
    const theirs = await customerOf(colleague);
    await expect(add(k, theirs.phone)).rejects.toMatchObject(reason('customer_held_by_colleague'));
    expect((await phonesOf(k.contactId)).map((p) => p.e164)).toEqual([k.phone]);
  });

  it('takes a number of another contact of the same customer', async () => {
    const k = await customerOf(caller);
    const family = newId();
    const number = `+91${phone()}`;
    await asMigrator(async (m) => {
      await m`insert into contacts (id, name, created_by) values (${family}, 'Family member', ${caller.id})`;
      await m`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${k.accountId}, ${family}, 'family', ${caller.id})`;
      await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${family}, ${number}, true, ${caller.id})`;
    });
    await add(k, number);
    expect((await phonesOf(k.contactId)).map((p) => p.e164)).toContain(number);
  });

  it('takes a number of another customer the caller may change', async () => {
    const k = await customerOf(caller);
    const mine = await customerOf(caller);
    await add(k, mine.phone);
    expect((await phonesOf(k.contactId)).map((p) => p.e164)).toContain(mine.phone);
  });

  it('waits for a lead typed at the same moment with the number, then refuses it', async () => {
    const k = await customerOf(caller);
    const number = phone();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      started = resolve;
    });
    // The colleague's lead form, held open after it has taken the number lock.
    const holdLead = defineCommand({
      name: 'test.lead.hold',
      permission: 'crm.lead.write',
      alsoRequires: [{ permission: 'crm.account.write', minScope: 'own' }],
      auditFields: [],
      input: z.object({ lead: CreateLeadInput }).strict(),
      output: z.object({ id: z.string() }).strict(),
      async handler(ctx, input) {
        const lead = await ctx.run(createLead, input.lead);
        started();
        await gate;
        return { id: lead.id };
      },
    });
    const colleagueLead = run(colleague, holdLead, {
      lead: {
        entityId: 1,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Racing customer', phone: number },
        account: { type: 'farm' },
      },
    });
    await holding;
    let settled = false;
    const change = add(k, number).finally(() => {
      settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(settled).toBe(false);
    release();
    await colleagueLead;
    await expect(change).rejects.toMatchObject(reason('customer_held_by_colleague'));
  });
});

describe('crm.note.add', () => {
  it('adds a note to the customer or to one of their leads', async () => {
    const k = await customerOf(caller);
    await run(caller, addNote, { entityId: 1, accountId: k.accountId, body: 'Wants a quote' });
    await run(caller, addNote, {
      entityId: 1,
      accountId: k.accountId,
      opportunityId: k.leadId,
      body: 'Call after the harvest',
    });
    const notes = (await timeline(k.accountId)).filter((r) => r.type === 'note');
    expect(notes.map((n) => [n.opportunity_id, n.body])).toEqual([
      [null, 'Wants a quote'],
      [k.leadId, 'Call after the harvest'],
    ]);
  });

  it('refuses a note on an archived lead, and on a customer read only through a lead', async () => {
    const k = await customerOf(caller);
    await asMigrator((m) => m`update opportunities set archived_at = now() where id = ${k.leadId}`);
    await expect(
      run(caller, addNote, {
        entityId: 1,
        accountId: k.accountId,
        opportunityId: k.leadId,
        body: 'Too late',
      }),
    ).rejects.toMatchObject(reason('lead_missing'));
    const other = await customerOf(caller);
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${newId()}, 1, ${other.accountId}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${colleague.id}, ${teamId}, ${caller.id})`,
    );
    await expect(
      run(colleague, addNote, { entityId: 1, accountId: other.accountId, body: 'Not mine' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a note on a lead of another customer, or by someone who cannot see it', async () => {
    const k = await customerOf(caller);
    const other = await customerOf(caller);
    await expect(
      run(caller, addNote, {
        entityId: 1,
        accountId: k.accountId,
        opportunityId: other.leadId,
        body: 'Wrong lead',
      }),
    ).rejects.toMatchObject(reason('lead_missing'));
    await expect(
      run(colleague, addNote, { entityId: 1, accountId: k.accountId, body: 'Not mine' }),
    ).rejects.toMatchObject(reason('account_missing'));
  });

  // Audit OPS-6: a company outside the request, and a customer the request's company does not
  // share; no note is written.
  it('refuses a note in another company, and on a customer that company does not share', async () => {
    const k = await customerOf(caller);
    await expect(
      run(caller, addNote, { entityId: 2, accountId: k.accountId, body: 'Elsewhere' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const everywhere = await createTestPrincipal('general_manager', [1, 2]);
    await expect(
      run(everywhere, addNote, { entityId: 2, accountId: k.accountId, body: 'Elsewhere' }),
    ).rejects.toMatchObject(reason('account_missing'));
    expect((await timeline(k.accountId)).filter((r) => r.type === 'note')).toEqual([]);
  });
});

// The refusals of a contact or a site edit, each command in turn (audit OPS-6): a role without
// crm.account.write, a company outside the request, and a customer the request's company does not
// share. Nothing is changed by any of them.
describe.each([
  {
    name: 'crm.contact.update',
    command: updateContact as AnyCommand,
    input: (k: Customer, entityId: number) => ({
      entityId,
      accountId: k.accountId,
      contactId: k.contactId,
      name: 'Refused change',
    }),
  },
  {
    name: 'crm.site.upsert',
    command: upsertSite as AnyCommand,
    input: (k: Customer, entityId: number) => ({
      entityId,
      accountId: k.accountId,
      type: 'rooftop',
      village: 'Refused village',
    }),
  },
])('$name refusals', ({ command, input }) => {
  async function untouched(k: Customer): Promise<void> {
    const [row] = await asMigrator(
      (m) => m<{ contact: string; sites: number }[]>`
        select (select name from contacts where id = ${k.contactId}) as contact,
               (select count(*)::int from customer_sites where account_id = ${k.accountId}) as sites`,
    );
    expect(row).toEqual({ contact: 'Edit customer', sites: 1 });
  }

  it('is refused without crm.account.write', async () => {
    const k = await customerOf(caller);
    const accounts = await createTestPrincipal('accounts', [1]);
    await expect(run(accounts, command, input(k, 1))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await untouched(k);
  });

  it('is refused for a company outside the request', async () => {
    const k = await customerOf(caller);
    await expect(run(caller, command, input(k, 2))).rejects.toMatchObject({ code: 'forbidden' });
    await untouched(k);
  });

  it('does not reach a customer the company of the request does not share', async () => {
    const k = await customerOf(caller);
    const everywhere = await createTestPrincipal('general_manager', [1, 2]);
    await expect(run(everywhere, command, input(k, 2))).rejects.toMatchObject(
      reason('account_missing'),
    );
    await untouched(k);
  });
});

describe('a form opened before a colleague changed the customer (AGENTS.md §5)', () => {
  let office: Principal;
  beforeAll(async () => {
    office = await createTestPrincipal('executive', [1]);
  });

  /** A customer of the caller's, and what the caller's page of it shows. */
  async function opened() {
    const k = await customerOf(caller);
    const of = { entityId: 1, accountId: k.accountId };
    const page = (ctx: Parameters<typeof loadAccount360>[0]) => loadAccount360(ctx, of);
    const by = (command: AnyCommand, input: object) => ({
      by: office,
      command,
      input: { ...of, ...input },
    });
    return { k, of, page, by };
  }

  /** Of a command, the caller's rows of the trail that keep what their page showed: none does. */
  async function seenKept(command: string) {
    const trail = await asMigrator(
      (m) => m<{ input_json: Record<string, unknown>; outcome: string }[]>`
        select input_json, outcome from audit_logs
         where command = ${command} and actor_principal_id = ${caller.id}`,
    );
    expect(trail.filter((row) => row.outcome === 'ok').length).toBeGreaterThan(0);
    return trail.filter((row) => 'seen' in row.input_json);
  }

  it('puts back no GSTIN and no name that a colleague corrected', async () => {
    const corrected = testGstin('08').gstin;
    const { k, of, page, by } = await opened();
    const { told } = await expectHeldToPage({
      reader: caller,
      page: async (ctx) => {
        const { name, type, gstin, billingStateCode } = (await page(ctx)).account;
        return { name, type, gstin, billingStateCode };
      },
      first: by(updateAccount, { gstin: corrected }),
      second: by(updateAccount, { name: 'Edit Customer Farm' }),
      press: (seen) =>
        executeCommand(caller, {}, updateAccount, {
          ...of,
          name: seen.name,
          type: seen.type,
          gstin: seen.gstin,
          billingStateCode: '08',
          seen,
        }),
      record: () => asMigrator((m) => m`select * from accounts where id = ${k.accountId}`),
    });
    expect(told).toMatchObject({
      changed: ['gstin'],
      by: { kind: 'person' },
      now: { name: 'Edit customer', gstin: corrected },
    });
    const [account] = await asMigrator(
      (m) => m`select name, gstin, billing_state_code from accounts where id = ${k.accountId}`,
    );
    expect(account).toEqual({
      name: 'Edit Customer Farm',
      gstin: corrected,
      billing_state_code: '08',
    });
    expect(await seenKept('crm.account.update')).toEqual([]);
  });

  it('a price tier is not set over one another Executive gave meanwhile', async () => {
    const [mine, theirs, last] = [newId(), newId(), newId()];
    await asMigrator(
      (m) =>
        m`insert into price_tiers ${m(
          [mine, theirs, last].map((id) => ({
            id,
            code: `edit_${testTag(8)}`,
            name: `Edit ${id}`,
          })),
        )}`,
    );
    const reader = await createTestPrincipal('executive', [1]);
    const { k, of, page, by } = await opened();
    const tierOf = () =>
      asMigrator((m) => m`select tier_id::text as tier from accounts where id = ${k.accountId}`);
    const { told } = await expectHeldToPage({
      reader,
      page: async (ctx) => ({ tierId: (await page(ctx)).account.tierId }),
      first: by(setAccountTier, { tierId: theirs }),
      second: by(setAccountTier, { tierId: last }),
      press: (seen) => executeCommand(reader, {}, setAccountTier, { ...of, tierId: mine, seen }),
      record: tierOf,
    });
    expect(told).toMatchObject({
      changed: ['tierId'],
      by: { kind: 'person' },
      now: { tierId: theirs },
    });
    expect(await tierOf()).toEqual([{ tier: mine }]);
  });

  it('a contact and their numbers stay as a colleague left them', async () => {
    const { k, of, page, by } = await opened();
    const added = `+91${phone()}`;
    const contact = { contactId: k.contactId };
    const { told } = await expectHeldToPage({
      reader: caller,
      page: async (ctx) => {
        const shown = (await page(ctx)).contacts.find((c) => c.id === k.contactId);
        if (!shown) throw new Error('the contact is not on the page');
        const { name, email, preferredLanguage, phones } = shown;
        return {
          name,
          email,
          preferredLanguage,
          phones: phones.map(({ id, e164, isPrimary }) => ({ id, e164, isPrimary })),
        };
      },
      first: by(updateContact, { ...contact, addPhones: [{ phone: added }] }),
      // An address whose name is a number (91 and a mobile number) is compared whole.
      second: by(updateContact, { ...contact, email: '919876543216@gmail.com' }),
      press: (seen) =>
        executeCommand(caller, {}, updateContact, {
          ...of,
          ...contact,
          name: 'Edit customer senior',
          email: seen.email,
          preferredLanguage: seen.preferredLanguage,
          seen,
        }),
      record: () =>
        asMigrator(
          (m) => m`select c.*, (select jsonb_agg(p order by p.id) from contact_phones p
                                 where p.contact_id = c.id) as phones
                     from contacts c where c.id = ${k.contactId}`,
        ),
    });
    expect(told).toMatchObject({ changed: ['phones'], by: { kind: 'person' } });
    expect(told.now.phones).toHaveLength(2);
    expect(await phonesOf(k.contactId)).toHaveLength(2);
    const [saved] = await asMigrator(
      (m) => m`select name, email from contacts where id = ${k.contactId}`,
    );
    expect(saved).toEqual({ name: 'Edit customer senior', email: '919876543216@gmail.com' });
    expect(await seenKept('crm.contact.update')).toEqual([]);
  });

  it('a site stays where a colleague put it', async () => {
    const { k, of, page, by } = await opened();
    const { siteId } = (await run(caller, upsertSite, {
      ...of,
      type: 'borewell',
      village: 'Danta',
      pin: '332001',
    })) as { siteId: string };
    const site = { siteId, type: 'borewell' as const };
    const { told, answer } = await expectHeldToPage({
      reader: caller,
      page: async (ctx) => {
        const shown = (await page(ctx)).sites.find((s) => s.id === siteId);
        if (!shown) throw new Error('the site is not on the page');
        const { type, address, village, tehsil, district, pin, stateCode, lat, lng } = shown;
        const location = lat === null || lng === null ? null : { lat, lng };
        return { type, address, village, tehsil, district, pin, stateCode, location };
      },
      first: by(upsertSite, { ...site, location: { lat: 27.6094, lng: 75.1399 } }),
      second: by(upsertSite, { ...site, village: 'Danta Ramgarh' }),
      press: ({ location, ...rest }) =>
        executeCommand(caller, {}, upsertSite, {
          ...of,
          ...rest,
          siteId,
          location,
          address: 'Plot 4',
          seen: { ...rest, location },
        }),
      record: () => asMigrator((m) => m`select * from customer_sites where id = ${siteId}`),
    });
    expect(told).toMatchObject({
      changed: ['location'],
      by: { kind: 'person' },
      now: { location: { lat: 27.6094, lng: 75.1399 }, village: 'Danta' },
    });
    expect(answer).toMatchObject({ siteId, accountId: k.accountId });
    const [saved] = await asMigrator(
      (m) => m`select address, village, lat::text from customer_sites where id = ${siteId}`,
    );
    expect(saved).toEqual({ address: 'Plot 4', village: 'Danta Ramgarh', lat: '27.609400' });
    expect(await seenKept('crm.site.upsert')).toEqual([]);
    // Nobody has read a site that is not there yet.
    await expect(
      run(caller, upsertSite, { ...of, type: 'borewell', seen: { ...told.now } }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});
