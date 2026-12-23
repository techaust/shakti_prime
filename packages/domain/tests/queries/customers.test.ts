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
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { recordConsent, withdrawConsent } from '../../src/commands/crm/consent';
import { createLead } from '../../src/commands/crm/create-lead';
import { addNote } from '../../src/commands/crm/customer';
import { createTag, tagLead } from '../../src/commands/crm/tags';
import { createTask } from '../../src/commands/crm/tasks';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  listCustomers,
  listMyTasks,
  listTimeline,
  loadAccount360,
} from '../../src/queries/crm/customers';
import { listLeads } from '../../src/queries/crm/list-leads';

// The customers list, Account 360, the timeline and the caller's tasks (docs/03-roadmap-appendix/phase1.md
// §6.5), each read under the caller's own policies.

afterAll(closeDb);

/**
 * A word no earlier run used, so each search here finds only this run's customers and each tag
 * made here is new: twelve random letters (a digit would make the text a phone search).
 */
const TAG = `Zq${testTag(12)}`;

let teamId: string;
let caller: Principal;
let colleague: Principal;
let lead: Principal;

beforeAll(async () => {
  teamId = await createTestTeam(1, 'customers query team');
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId });
  colleague = await createTestPrincipal('tele_caller_cc', [1], { teamId });
  lead = await createTestPrincipal('sales_team_lead', [1], { teamId });
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}

const read = <T>(
  who: Principal,
  query: (ctx: never, input: unknown) => Promise<T>,
  input: unknown,
) => asPrincipal(who, (ctx) => query(ctx as never, input));

/** The lead's row on the caller's leads list (their own leads, newest change first). */
async function listedLead(who: Principal, leadId: string) {
  const page = await asPrincipal(who, (ctx) => listLeads(ctx, { limit: 200 }));
  const row = page.items.find((l) => l.id === leadId);
  if (row === undefined) throw new Error(`lead ${leadId} is not on the list`);
  return row;
}

async function customer(owner: Principal, name: string, village: string, number = testPhone()) {
  const made = (await run(owner, createLead, {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: `${name} contact`, phone: number },
    account: { type: 'farm', name },
    site: { type: 'borewell', village },
  })) as { id: string; account: { id: string }; contact: { id: string } };
  return { leadId: made.id, accountId: made.account.id, contactId: made.contact.id, number };
}

interface Page {
  items: { accountId: string; name: string; phoneLast4: string | null }[];
  nextCursor: string | null;
}

describe('listCustomers', () => {
  it('lists the caller’s customers by name, a page at a time, and finds them by name, village or phone', async () => {
    const one = await customer(caller, `${TAG} Anil`, `${TAG}pur`);
    const two = await customer(caller, `${TAG} Bina`, 'Churu');
    const three = await customer(caller, `${TAG} Chetan`, 'Sikar', testPhone());
    const hidden = await customer(colleague, `${TAG} Dev`, 'Sikar');

    const first = (await read(caller, listCustomers, { q: TAG, limit: 2 })) as Page;
    expect(first.items.map((r) => r.name)).toEqual([`${TAG} Anil`, `${TAG} Bina`]);
    expect(first.items[0]?.phoneLast4).toBe(one.number.slice(-4));
    const second = (await read(caller, listCustomers, {
      q: TAG,
      limit: 2,
      cursor: first.nextCursor,
    })) as Page;
    expect(second.items.map((r) => r.name)).toEqual([`${TAG} Chetan`]);
    expect(second.nextCursor).toBeNull();

    const byVillage = (await read(caller, listCustomers, { q: `${TAG}pur` })) as Page;
    expect(byVillage.items.map((r) => r.accountId)).toEqual([one.accountId]);
    const byPhone = (await read(caller, listCustomers, { q: three.number.slice(-6) })) as Page;
    expect(byPhone.items.map((r) => r.accountId)).toContain(three.accountId);
    const byContact = (await read(caller, listCustomers, { q: `${TAG} Bina contact` })) as Page;
    expect(byContact.items.map((r) => r.accountId)).toEqual([two.accountId]);

    // A colleague's customer is not the caller's; their team lead sees both.
    expect(first.items.concat(second.items).map((r) => r.accountId)).not.toContain(
      hidden.accountId,
    );
    const team = (await read(lead, listCustomers, { q: TAG, limit: 10 })) as Page;
    expect(team.items.map((r) => r.accountId)).toContain(hidden.accountId);
  });

  it('shows a customer read through a lead of the caller (0057), never to an agent', async () => {
    const k = await customer(colleague, `${TAG} Through`, 'Nagaur');
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${newId()}, 1, ${k.accountId}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${caller.id}, ${teamId}, ${colleague.id})`,
    );
    const mine = (await read(caller, listCustomers, { q: `${TAG} Through` })) as Page;
    expect(mine.items.map((r) => r.accountId)).toEqual([k.accountId]);
    const seed = AGENT_PRINCIPAL_SEED.find((a) => a.roleKey === 'agent:triage');
    const triage = principalFor('agent:triage', [1], { id: seed?.id ?? '' });
    // Agents work without customers' names or phones (docs/07-security.md §3.3).
    await expect(read(triage, listCustomers, { q: `${TAG} Through` })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('says when a search found more customers than it lists', async () => {
    const word = `${TAG}many`;
    await asMigrator(
      (m) => m`
        with made as (
          insert into accounts (id, type, name, created_by)
          select app.uuid_v7(), 'farm', ${word} || ' ' || g, ${caller.id}
            from generate_series(1, 201) g
          returning id)
        insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        select app.uuid_v7(), made.id, 1, ${caller.id}, ${teamId}, ${caller.id} from made`,
    );
    const many = (await read(caller, listCustomers, { q: word })) as Page & { truncated: boolean };
    expect(many.truncated).toBe(true);
    expect(many.items).toHaveLength(50);
    const few = (await read(caller, listCustomers, { q: `${word} 17` })) as Page & {
      truncated: boolean;
    };
    expect(few.truncated).toBe(false);
  });

  it('is refused to a role that reads neither customers nor leads', async () => {
    await expect(read(principalFor('agent:sizing', [1]), listCustomers, {})).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('loadAccount360 and listTimeline', () => {
  it('brings the customer, contacts, sites, leads with tags, open tasks, consents and the timeline', async () => {
    const k = await customer(caller, `${TAG} Full`, 'Jhunjhunu');
    const tag = (await run(lead, createTag, { entityId: 1, name: `${TAG} mela` })) as {
      id: string;
    };
    await run(caller, tagLead, { entityId: 1, opportunityId: k.leadId, tagId: tag.id });
    await run(caller, createTask, {
      entityId: 1,
      opportunityId: k.leadId,
      kind: 'callback',
      dueAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await run(caller, recordConsent, {
      entityId: 1,
      accountId: k.accountId,
      contactId: k.contactId,
      channel: 'call',
      purpose: 'service',
      source: 'verbal',
      textVersion: 'v1',
      givenAt: new Date().toISOString(),
    });
    const view = (await read(caller, loadAccount360, { accountId: k.accountId })) as {
      entityId: number;
      canEdit: boolean;
      contacts: { phones: { e164: string; isPrimary: boolean }[] }[];
      sites: { village: string }[];
      leads: { id: string; tags: { name: string }[] }[];
      tasks: { kind: string }[];
      consents: { channel: string }[];
      tags: { id: string }[];
      timeline: { items: { type: string }[] };
    };
    expect(view.entityId).toBe(1);
    expect(view.canEdit).toBe(true);
    expect(view.contacts[0]?.phones).toEqual([
      expect.objectContaining({ e164: `+91${k.number}`, isPrimary: true }),
    ]);
    expect(view.sites.map((s) => s.village)).toEqual(['Jhunjhunu']);
    expect(view.leads.map((l) => [l.id, l.tags.map((t) => t.name)])).toEqual([
      [k.leadId, [`${TAG} mela`]],
    ]);
    expect(view.tasks.map((t) => t.kind)).toEqual(['callback']);
    expect(view.consents.map((c) => c.channel)).toEqual(['call']);
    expect(view.tags.map((t) => t.id)).toContain(tag.id);
    // The order of rows is tested by the paging test below; here, that every change is there.
    expect(view.timeline.items.map((i) => i.type).sort()).toEqual([
      'consent_recorded',
      'lead_created',
      'tagged',
      'task_created',
    ]);
  });

  it('offers a group tag to archive only in a request for every company', async () => {
    const k = await customer(caller, `${TAG} Tags`, 'Churu');
    const can = async (who: Principal) => {
      const view = await read(who, loadAccount360, { accountId: k.accountId, entityId: 1 });
      return [view.canManageTags, view.canArchiveGroupTags];
    };
    const everywhere = await createTestPrincipal('executive');
    expect(await can(everywhere)).toEqual([true, true]);
    expect(await can({ ...everywhere, entityIds: [1, 2, 3] })).toEqual([true, false]);
    expect(await can(caller)).toEqual([false, false]);
  });

  it('says when the customer withdrew consent to calls and gave none since (CRM-10)', async () => {
    const k = await customer(caller, `${TAG} Calls`, 'Churu');
    // Account 360 and the leads list read it by the same rule (#168 review, hardening review 6);
    // with no one else holding the number, the customer's own rule and the dial rules' agree (E1).
    const withdrawn = async () => {
      const view = await read(caller, loadAccount360, { accountId: k.accountId });
      const row = await listedLead(caller, k.leadId);
      expect(row.callConsentWithdrawn).toBe(view.callOptOut);
      expect(view.callOptOut).toBe(view.callConsentWithdrawn);
      return view.callConsentWithdrawn;
    };
    expect(await withdrawn()).toBe(false);
    const consent = (textVersion: string) =>
      run(caller, recordConsent, {
        entityId: 1,
        accountId: k.accountId,
        contactId: k.contactId,
        channel: 'call',
        purpose: 'service',
        source: 'verbal',
        textVersion,
        givenAt: new Date().toISOString(),
      }) as Promise<{ id: string }>;
    const given = await consent('v1');
    expect(await withdrawn()).toBe(false);
    await run(caller, withdrawConsent, {
      entityId: 1,
      accountId: k.accountId,
      consentId: given.id,
    });
    expect(await withdrawn()).toBe(true);
    // A consent to calls given after the withdrawal makes the number one to call again.
    await consent('v2');
    expect(await withdrawn()).toBe(false);
  });

  it('marks a number on the do-not-disturb list on the leads list, which then offers no call', async () => {
    const k = await customer(caller, `${TAG} Dnd`, 'Churu');
    expect(await listedLead(caller, k.leadId)).toMatchObject({
      phoneIsDnd: false,
      callConsentWithdrawn: false,
    });
    await asMigrator(
      (m) => m`update contact_phones set is_dnd = true where contact_id = ${k.contactId}`,
    );
    expect(await listedLead(caller, k.leadId)).toMatchObject({
      phoneIsDnd: true,
      callConsentWithdrawn: false,
    });
  });

  it('is not found for a customer the caller cannot read, or in another company', async () => {
    const k = await customer(colleague, `${TAG} Hidden`, 'Churu');
    await expect(read(caller, loadAccount360, { accountId: k.accountId })).rejects.toMatchObject({
      details: { reason: 'account_missing' },
    });
    const everywhere = await createTestPrincipal('general_manager', [1, 2]);
    await expect(
      read(everywhere, loadAccount360, { accountId: k.accountId, entityId: 2 }),
    ).rejects.toMatchObject({ details: { reason: 'account_missing' } });
  });

  it('pages rows written in one transaction one at a time, each once', async () => {
    // A lead with a consent writes lead_created and consent_recorded at one instant.
    const made = (await run(caller, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `${TAG} Same moment`, phone: testPhone() },
      account: { type: 'farm' },
      consent: { channel: 'call', purpose: 'service', source: 'verbal', textVersion: 'v1' },
    })) as { account: { id: string } };
    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const page = (await read(caller, listTimeline, {
        entityId: 1,
        accountId: made.account.id,
        limit: 1,
        ...(cursor ? { cursor } : {}),
      })) as { items: { id: string; type: string }[]; nextCursor: string | null };
      seen.push(...page.items.map((i) => i.type));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen.sort()).toEqual(['consent_recorded', 'lead_created']);
  });

  it('pages the timeline newest first without losing rows written in one moment', async () => {
    const k = await customer(caller, `${TAG} Notes`, 'Churu');
    for (let i = 0; i < 5; i++) {
      await run(caller, addNote, {
        entityId: 1,
        accountId: k.accountId,
        body: `note ${String(i)}`,
      });
    }
    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const page = (await read(caller, listTimeline, {
        entityId: 1,
        accountId: k.accountId,
        limit: 2,
        ...(cursor ? { cursor } : {}),
      })) as { items: { id: string; body: string | null }[]; nextCursor: string | null };
      seen.push(...page.items.map((i) => i.body ?? 'lead'));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['note 4', 'note 3', 'note 2', 'note 1', 'note 0', 'lead']);

    const ofLead = (await read(caller, listTimeline, {
      entityId: 1,
      opportunityId: k.leadId,
    })) as { items: { type: string }[] };
    expect(ofLead.items.map((i) => i.type)).toEqual(['lead_created']);
    await expect(
      read(caller, listTimeline, { entityId: 1, accountId: k.accountId, cursor: 'nonsense' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('listMyTasks', () => {
  it('lists the caller’s open tasks, soonest first', async () => {
    const owner = await createTestPrincipal('tele_caller_cc', [1], { teamId });
    const k = await customer(owner, `${TAG} Tasks`, 'Churu');
    const due = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    for (const [kind, h] of [
      ['review', 30],
      ['callback', 2],
      ['follow_up', 10],
    ] as const) {
      await run(owner, createTask, { entityId: 1, opportunityId: k.leadId, kind, dueAt: due(h) });
    }
    const first = (await read(owner, listMyTasks, { limit: 2 })) as {
      items: { kind: string; accountName: string }[];
      nextCursor: string | null;
    };
    expect(first.items.map((t) => t.kind)).toEqual(['callback', 'follow_up']);
    expect(first.items[0]?.accountName).toBe(`${TAG} Tasks`);
    const rest = (await read(owner, listMyTasks, { limit: 2, cursor: first.nextCursor })) as {
      items: { kind: string }[];
    };
    expect(rest.items.map((t) => t.kind)).toEqual(['review']);
  });
});
