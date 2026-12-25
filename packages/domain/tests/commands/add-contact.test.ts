import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  PIPELINE_SEED,
  stageId,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { addContact } from '../../src/commands/crm/add-contact';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadAccount360 } from '../../src/queries/crm/customers';

// crm.contact.add: a second person of a customer, by who may change the customer (ADR 0008).

afterAll(closeDb);

let caller: Principal;
let colleague: Principal;

beforeAll(async () => {
  const teamId = await createTestTeam(1, 'second person team');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId });
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId });
});

async function customerOf(owner: Principal, entityId = 1) {
  const phone = testPhone();
  const lead = await asPrincipal(owner, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Second person customer', phone, preferredLanguage: 'hinglish' },
        account: { type: 'farm' },
      },
    ),
  );
  return { accountId: lead.account.id, ownerId: lead.contact?.id ?? '', phone };
}

const add = (principal: Principal, accountId: string, over: Record<string, unknown> = {}) =>
  asPrincipal(principal, (context) =>
    runCommand(
      addContact,
      { context, audit, outbox },
      {
        entityId: 1,
        accountId,
        name: 'Sunil Choudhary',
        role: 'family',
        phone: testPhone(),
        ...over,
      },
    ),
  );

const peopleOf = (accountId: string) =>
  asMigrator(
    (m) => m<{ name: string; role: string; language: string; e164: string; main: boolean }[]>`
      select c.name, ac.role, c.preferred_language as language, p.e164, p.is_primary as main
        from account_contacts ac
        join contacts c on c.id = ac.contact_id
        join contact_phones p on p.contact_id = c.id
       where ac.account_id = ${accountId}
       order by ac.created_at, ac.role = 'owner' desc`,
  );

const reason = (r: string) => ({ details: { reason: r } });

describe('crm.contact.add', () => {
  it('adds the person with their number, the audit row and one timeline row', async () => {
    const k = await customerOf(caller);
    const phone = testPhone();
    const answer = await add(caller, k.accountId, {
      name: '  Sunil Choudhary ',
      phone: `0${phone.slice(0, 5)} ${phone.slice(5)}`,
      preferredLanguage: 'en',
    });
    expect(answer).toMatchObject({ accountId: k.accountId, siteId: null });
    expect(await peopleOf(k.accountId)).toEqual([
      expect.objectContaining({ role: 'owner', e164: `+91${k.phone}` }),
      { name: 'Sunil Choudhary', role: 'family', language: 'en', e164: `+91${phone}`, main: true },
    ]);

    const [row] = await asMigrator(
      (m) => m<{ entity_id: number; before_json: unknown; after_json: Record<string, unknown> }[]>`
        select entity_id, before_json, after_json from audit_logs
         where command = 'crm.contact.add' and aggregate_id = ${answer.contactId}`,
    );
    expect(row).toMatchObject({
      entity_id: 1,
      after_json: { name: 'Sunil Choudhary', contactRole: 'family', preferredLanguage: 'en' },
    });
    // A number keeps only its last four digits in the audit trail.
    expect(JSON.stringify(row)).not.toContain(phone);

    const rows = await asMigrator(
      (m) => m<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from activities
         where account_id = ${k.accountId} and type = 'customer_updated'`,
    );
    expect(rows).toEqual([
      {
        type: 'customer_updated',
        payload_json: { contactId: answer.contactId, changed: 'contactAdded' },
      },
    ]);
    const page = await asPrincipal(caller, (ctx) =>
      loadAccount360(ctx, { accountId: k.accountId, entityId: 1 }),
    );
    expect(page.contacts.map((c) => [c.name, c.role])).toEqual([
      ['Second person customer', 'owner'],
      ['Sunil Choudhary', 'family'],
    ]);
  });

  it('is refused to a reader without the customer write, and to an agent', async () => {
    const k = await customerOf(caller);
    const accounts = await createTestPrincipal('accounts', [1]);
    await expect(add(accounts, k.accountId)).rejects.toMatchObject({ code: 'forbidden' });
    // An agent is refused even with every right a caller has.
    await expect(add({ ...caller, kind: 'agent' }, k.accountId)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await peopleOf(k.accountId)).toHaveLength(1);
  });

  it('is refused for a company outside the request, and for a customer of another company', async () => {
    const k = await customerOf(caller);
    await expect(add(caller, k.accountId, { entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const manager = await createTestPrincipal('general_manager', [2]);
    await expect(add(manager, k.accountId, { entityId: 2 })).rejects.toMatchObject({
      code: 'not_found',
      ...reason('account_missing'),
    });
    expect(await peopleOf(k.accountId)).toHaveLength(1);
  });

  it('is refused for a colleague’s customer, seen or not', async () => {
    const k = await customerOf(caller);
    await expect(add(colleague, k.accountId)).rejects.toMatchObject(reason('account_missing'));
    // A lead of the colleague on it lets them read the customer, not change it (0057).
    await asMigrator(
      (m) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id,
                                          owner_id, team_id, created_by)
        values (${newId()}, 1, ${k.accountId}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)},
                ${colleague.id}, ${colleague.teamId ?? null}, ${caller.id})`,
    );
    await expect(add(colleague, k.accountId)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await peopleOf(k.accountId)).toHaveLength(1);
  });

  it('refuses the number of a customer a colleague looks after, in the lead form’s words', async () => {
    const mine = await customerOf(caller);
    const theirs = await customerOf(colleague);
    await expect(add(caller, mine.accountId, { phone: theirs.phone })).rejects.toMatchObject({
      code: 'conflict',
      ...reason('customer_held_by_colleague'),
    });
    expect(await peopleOf(mine.accountId)).toHaveLength(1);
  });

  it('refuses a number a person of the customer has, also when two add it at once', async () => {
    const k = await customerOf(caller);
    await expect(add(caller, k.accountId, { phone: k.phone })).rejects.toMatchObject({
      code: 'conflict',
      ...reason('phone_already_on_customer'),
    });
    const phone = testPhone();
    const both = await Promise.allSettled([
      add(caller, k.accountId, { phone }),
      add(caller, k.accountId, { phone, name: 'Sunil C' }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(both.find((r) => r.status === 'rejected')).toMatchObject({
      reason: reason('phone_already_on_customer'),
    });
    expect(await peopleOf(k.accountId)).toHaveLength(2);
  });

  it('refuses it also when the two add it at once from two companies of the customer', async () => {
    const k = await customerOf(caller);
    const [here, there] = [
      await createTestPrincipal('general_manager', [1]),
      await createTestPrincipal('general_manager', [2]),
    ];
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${k.accountId}, 2, ${there.id}, ${there.id})`,
    );
    const phone = testPhone();
    const person = (name: string, entityId: number) => ({
      entityId,
      accountId: k.accountId,
      name,
      role: 'family',
      phone,
    });
    let letGo = () => {};
    const gate = new Promise<void>((open) => {
      letGo = open;
    });
    let added = () => {};
    const firstAdded = new Promise<void>((done) => {
      added = done;
    });
    // The first has added the person and has not finished when the second begins.
    const first = asPrincipal(here, async (context) => {
      await runCommand(addContact, { context, audit, outbox }, person('Sunil', 1));
      added();
      await gate;
    });
    await firstAdded;
    let settled = false;
    const second = asPrincipal(there, (context) =>
      runCommand(addContact, { context, audit, outbox }, person('Sunil C', 2)),
    ).then(
      () => 'added',
      (error: unknown) => error,
    );
    void second.then(() => {
      settled = true;
    });
    // The second is let on once it waits for the first, or has finished without waiting.
    const waits = async () => {
      const rows = await asMigrator(
        (m) => m`select 1 from pg_locks l join pg_stat_activity a using (pid)
                  where l.locktype = 'advisory' and not l.granted
                    and a.datname = current_database()`,
      );
      return rows.length > 0;
    };
    await expect.poll(async () => settled || (await waits()), { timeout: 10_000 }).toBe(true);
    letGo();
    await first;
    expect(await second).toMatchObject(reason('phone_already_on_customer'));
    expect((await peopleOf(k.accountId)).filter((p) => p.e164 === `+91${phone}`)).toHaveLength(1);
  });

  it('refuses a second owner, and takes one where the customer has none', async () => {
    const k = await customerOf(caller);
    await expect(add(caller, k.accountId, { role: 'owner' })).rejects.toMatchObject({
      code: 'conflict',
      ...reason('contact_owner_exists'),
    });
    // As an erasure of the owner leaves a customer that other people are on.
    await asMigrator((m) => m`delete from account_contacts where account_id = ${k.accountId}`);
    const two = await Promise.allSettled([
      add(caller, k.accountId, { role: 'owner', name: 'New owner' }),
      add(caller, k.accountId, { role: 'owner', name: 'Other owner' }),
    ]);
    expect(two.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(two.find((r) => r.status === 'rejected')).toMatchObject({
      reason: reason('contact_owner_exists'),
    });
    expect((await peopleOf(k.accountId)).map((p) => p.role)).toEqual(['owner']);
  });

  it('refuses a number that is not one, and an unknown role', async () => {
    const k = await customerOf(caller);
    for (const over of [{ phone: '98290' }, { role: 'cousin' }, { name: 'S' }]) {
      await expect(add(caller, k.accountId, over)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });
});
