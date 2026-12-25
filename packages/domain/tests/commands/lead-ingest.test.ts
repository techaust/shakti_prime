import { createHash, randomBytes } from 'node:crypto';
import {
  MESSAGE_MAX,
  newId,
  UNNAMED_CUSTOMER_NAMES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type IngestKeyDto,
  type IngestSourceDto,
  type LeadIngestResultDto,
  type LeadQualificationDto,
  type Principal,
  type SavedIngestSourceDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { closeWebhookDb, storeWebhookDelivery } from '@shakti/db/webhooks';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { ingestLead } from '../../src/commands/crm/ingest-lead';
import {
  archiveIngestSource,
  createIngestKey,
  recordSourceQuestions,
  revokeIngestKey,
  setIngestSource,
} from '../../src/commands/crm/ingest-sources';
import { setLeadQualification } from '../../src/commands/crm/lead-qualification';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import { claimWebhook, markWebhook } from '../../src/commands/webhooks/inbox';
import { listUnownedIngestLeads, readWaitingLeads } from '../../src/queries/crm/ingest-sources';
import { moveOpportunityStage } from '../../src/commands/crm/move-opportunity-stage';
import { updateStage } from '../../src/commands/crm/pipeline-settings';
import { newIngestKey } from '../../src/crm/ingest-key';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { behind } from '../fixtures/behind';

// I1 Lead Ads, lead forms and website ingest (docs/03-roadmap-appendix/phase2.md §6.2, PRD CRM-01
// and CRM-02): the platform makes or attaches a lead from an integration through the
// `crm.ingest.run` definers, with its source, company, attribution, consent and owner; an Executive
// connects forms and makes website keys; whoever may write a lead records its qualification facts.
// Company 2 holds the suite's callers; every other caller profile of the company is set away first,
// so the round-robin reads only this run's callers.

const ENTITY = 2;
const PUMPS = PIPELINE_SEED.find((p) => p.key === 'farmer_pumps');
const ROOFTOP = PIPELINE_SEED.find((p) => p.key === 'residential_rooftop');
if (!PUMPS || !ROOFTOP) throw new Error('the seeded pipelines are missing');

const cipher = envelopeCipher(localKeyProvider(randomBytes(32).toString('base64')));

let exec: Principal;
let execElsewhere: Principal;
let gm: Principal;
let callerA: Principal;
let callerB: Principal;
let colleague: Principal;
let teamLeadId: string;

const workers = (entityIds: readonly number[] = [ENTITY]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run<T>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  idempotencyKey?: string,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(
      command,
      {
        context,
        audit,
        outbox,
        fieldCipher: cipher,
        ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
      },
      input,
    ),
  ) as Promise<T>;
}

async function refusal(
  promise: Promise<unknown>,
): Promise<{ code: string | undefined; reason: string | undefined }> {
  try {
    await promise;
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: string } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected a refusal');
}

/** Every caller profile of the company but these people's is away; these are present. */
async function onlyPresent(...userIds: string[]): Promise<void> {
  await asMigrator(async (m) => {
    await m`update caller_profiles set presence = 'away' where entity_id = ${ENTITY}`;
    for (const id of userIds) {
      await m`insert into caller_profiles (id, user_id, entity_id, presence)
                values (${newId()}, ${id}, ${ENTITY}, 'present')
              on conflict (user_id, entity_id) do update set presence = 'present'`;
    }
  });
}

function lead(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    entityId: ENTITY,
    channel: 'meta_ads',
    pipelineKey: 'farmer_pumps',
    externalId: newId(),
    contact: { name: 'Ramesh Kumar', phone: testPhone() },
    ...overrides,
  };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [ENTITY]);
  execElsewhere = await createTestPrincipal('executive', [1]);
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  const team = await createTestTeam(ENTITY, 'ingest team');
  const a = await createTestUser([{ entityId: ENTITY, roleKey: 'tele_caller_cc', teamId: team }]);
  callerA = await createTestPrincipal('tele_caller_cc', [ENTITY], { id: a.id, teamId: team });
  const b = await createTestUser([{ entityId: ENTITY, roleKey: 'tele_caller_cc', teamId: team }]);
  callerB = await createTestPrincipal('tele_caller_cc', [ENTITY], { id: b.id, teamId: team });
  const c = await createTestUser([{ entityId: ENTITY, roleKey: 'tele_caller_lc', teamId: team }]);
  colleague = await createTestPrincipal('tele_caller_lc', [ENTITY], { id: c.id, teamId: team });
  const lead = await createTestUser([
    { entityId: ENTITY, roleKey: 'sales_team_lead', teamId: team },
  ]);
  teamLeadId = lead.id;
});

afterAll(async () => {
  await closeWebhookDb();
  await closeDb();
});

describe('crm.lead.ingest', () => {
  it("is 'forbidden' to every person and agent: it is the platform's alone", async () => {
    for (const who of [exec, gm, callerA, principalFor('agent:concierge', [ENTITY])]) {
      expect(await refusal(run(who, ingestLead, lead()))).toMatchObject({ code: 'forbidden' });
    }
  });

  it('refuses a company outside the request', async () => {
    expect(await refusal(run(workers([1]), ingestLead, lead()))).toMatchObject({
      code: 'forbidden',
    });
  });

  it('makes a lead for a new customer with its source, attribution, consent and qualification, owned by a present caller', async () => {
    await onlyPresent(callerA.id);
    const phone = testPhone();
    const out = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({
        contact: { name: 'Sunita Devi', phone },
        site: { village: 'Kishangarh', pin: '305801' },
        attribution: { campaignId: '23851234567890123', adId: '23851234567890124', formId: '991' },
        consent: {
          channels: ['call', 'whatsapp'],
          purpose: 'service',
          textVersion: 'meta-form-v1',
          givenAt: new Date().toISOString(),
        },
        qualification: { pumpDepthFt: 180, requiredHp: 7.5 },
        message: 'Need a pump before the season',
      }),
    );
    expect(out).toMatchObject({
      outcome: 'created',
      entityId: ENTITY,
      ownerId: callerA.id,
      assignedTo: 'caller',
    });

    const [row] = await asMigrator(
      (m) => m<
        { source: string; campaign: Record<string, string>; team: string | null; owner: string }[]
      >`
        select ls.code as source, o.campaign_json as campaign, o.team_id as team, o.owner_id as owner
          from opportunities o join lead_sources ls on ls.id = o.source_id
         where o.id = ${out.leadId}`,
    );
    expect(row).toMatchObject({
      source: 'meta_ads',
      campaign: { campaignId: '23851234567890123', adId: '23851234567890124', formId: '991' },
      owner: callerA.id,
      team: callerA.teamId,
    });
    const consents = await asMigrator(
      (m) => m<{ channel: string; source: string; text_version: string }[]>`
        select channel, source, text_version from consents where contact_id = ${out.contactId}
         order by channel`,
    );
    expect(consents).toEqual([
      { channel: 'call', source: 'web_form', text_version: 'meta-form-v1' },
      { channel: 'whatsapp', source: 'web_form', text_version: 'meta-form-v1' },
    ]);
    const [facts] = await asMigrator(
      (m) => m<{ depth: number; hp: string }[]>`
        select pump_depth_ft as depth, required_hp as hp from lead_qualifications
         where opportunity_id = ${out.leadId}`,
    );
    expect(facts).toEqual({ depth: 180, hp: '7.50' });
    const timeline = await asMigrator(
      (m) => m<{ type: string; body: string | null }[]>`
        select type, body from activities where account_id = ${out.accountId} order by type`,
    );
    expect(timeline.map((t) => t.type)).toEqual([
      'consent_recorded',
      'consent_recorded',
      'lead_created',
      'note',
    ]);
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${out.leadId}`,
    );
    expect(events).toEqual([
      {
        type: 'crm.lead.created',
        payload_json: {
          v: 1,
          pipelineKey: 'farmer_pumps',
          sourceCode: 'meta_ads',
          existingAccount: false,
        },
      },
    ]);
    // The caller reads the lead and its customer under their own rules.
    const [seen] = (await asPrincipal(callerA, (ctx) =>
      ctx.tx.execute(sql`select count(*)::int as n from opportunities where id = ${out.leadId}`),
    )) as unknown as { n: number }[];
    expect(seen?.n).toBe(1);
  });

  it('records no consent when the form had none ticked, and none for a WhatsApp message', async () => {
    await onlyPresent(callerA.id);
    const web = await run<LeadIngestResultDto>(workers(), ingestLead, lead({ channel: 'website' }));
    const whatsapp = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({
        channel: 'whatsapp',
        attribution: { ctwaClid: 'ARAkLkA8rmlFeiCktEJQ', referralSourceType: 'ad' },
      }),
    );
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from consents
         where contact_id in (${web.contactId}, ${whatsapp.contactId})`,
    );
    expect(count?.n).toBe(0);
    const [source] = await asMigrator(
      (m) => m<{ code: string; campaign: Record<string, string> }[]>`
        select ls.code, o.campaign_json as campaign from opportunities o
          join lead_sources ls on ls.id = o.source_id where o.id = ${whatsapp.leadId}`,
    );
    expect(source).toEqual({
      code: 'whatsapp',
      campaign: { ctwaClid: 'ARAkLkA8rmlFeiCktEJQ', referralSourceType: 'ad' },
    });
  });

  it('goes round the present callers by the fewest open leads, in turn', async () => {
    await onlyPresent(callerA.id, callerB.id);
    // Both start level: each gets one, whichever goes first.
    await asMigrator(
      (m) => m`update opportunities set state = 'lost'
                where owner_id in (${callerA.id}, ${callerB.id}) and state = 'open'`,
    );
    const first = await run<LeadIngestResultDto>(workers(), ingestLead, lead());
    const second = await run<LeadIngestResultDto>(workers(), ingestLead, lead());
    expect(new Set([first.ownerId, second.ownerId])).toEqual(new Set([callerA.id, callerB.id]));
    expect(first.assignedTo).toBe('caller');
  });

  it('makes nothing more for a repeated event with the same key', async () => {
    await onlyPresent(callerA.id);
    const input = lead();
    const key = `meta_leadgen:${String(input.externalId)}`;
    const once = await run<LeadIngestResultDto>(workers(), ingestLead, input, key);
    const again = await run<LeadIngestResultDto>(workers(), ingestLead, input, key);
    expect(again).toEqual(once);
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from opportunities where account_id = ${once.accountId}`,
    );
    expect(count?.n).toBe(1);
  });

  it("adds a repeat enquiry to the customer's open lead of the business line", async () => {
    await onlyPresent(callerA.id);
    const phone = testPhone();
    const first = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({ contact: { name: 'Mohan Lal', phone } }),
    );
    const repeat = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({
        channel: 'google_ads',
        contact: { name: 'Mohan Lal', phone },
        qualification: { pumpDepthFt: 240, sanctionedLoadKw: 5 },
        consent: {
          channels: ['call'],
          purpose: 'service',
          textVersion: 'google-form-v2',
          givenAt: new Date().toISOString(),
        },
      }),
    );
    expect(repeat).toMatchObject({
      outcome: 'attached',
      leadId: first.leadId,
      accountId: first.accountId,
      ownerId: first.ownerId,
      assignedTo: 'lead_owner',
    });
    const [facts] = await asMigrator(
      (m) => m<{ depth: number | null; load: string | null }[]>`
        select pump_depth_ft as depth, sanctioned_load_kw as load from lead_qualifications
         where opportunity_id = ${first.leadId}`,
    );
    // The lead had no facts: the repeat fills them.
    expect(facts).toEqual({ depth: 240, load: '5.00' });
    const events = await asOutboxPublisher(
      (p) => p<{ type: string }[]>`
        select type from outbox_events where aggregate_id = ${first.leadId} order by sequence`,
    );
    expect(events.map((e) => e.type)).toEqual(['crm.lead.created', 'crm.lead.attached']);
  });

  it('gives a new enquiry of a customer a colleague looks after to that colleague, as routed work', async () => {
    await onlyPresent(callerA.id);
    const phone = testPhone();
    const made = await run<{ account: { id: string } }>(colleague, createLead, {
      entityId: ENTITY,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Kailash Choudhary', phone },
      account: { type: 'farm' },
    });
    const out = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({ pipelineKey: 'residential_rooftop', contact: { name: 'Kailash', phone } }),
    );
    expect(out).toMatchObject({
      outcome: 'created',
      accountId: made.account.id,
      ownerId: colleague.id,
      assignedTo: 'customer_owner',
    });
    const [item] = await asMigrator(
      (m) => m<{ kind: string; assignee: string; subject: string }[]>`
        select kind, assignee_id as assignee, subject_id as subject from inbox_items
         where subject_id = ${out.leadId}`,
    );
    expect(item).toEqual({ kind: 'routed_work', assignee: colleague.id, subject: out.leadId });
  });

  it('puts an enquiry that comes while its customer is joined or separated on the one with the number', async () => {
    await onlyPresent(callerA.id);
    const customer = async (name: string) => {
      const phone = testPhone();
      const made = await run<{ account: { id: string } }>(callerA, createLead, {
        entityId: ENTITY,
        pipelineKey: 'farmer_pumps',
        contact: { name, phone },
        account: { type: 'farm' },
      });
      return { phone, accountId: made.account.id };
    };
    const [kept, away] = [await customer('Kailash Saini'), await customer('Kailash S')];
    const enquiry = () =>
      run<LeadIngestResultDto>(
        workers(),
        ingestLead,
        lead({
          pipelineKey: 'residential_rooftop',
          contact: { name: 'Kailash S', phone: away.phone },
        }),
      );
    const during = (command: AnyCommand, input: unknown) => {
      let answer: unknown;
      return behind(
        (held) =>
          asPrincipal(gm, async (context) => {
            answer = await runCommand(command, { context, audit, outbox }, input);
            await held();
          }),
        enquiry,
      ).then((second) => ({ second, answer }));
    };
    const joined = await during(mergeCustomers, {
      entityId: ENTITY,
      keptAccountId: kept.accountId,
      mergedAccountId: away.accountId,
    });
    expect(joined.second).toMatchObject({
      status: 'fulfilled',
      value: { outcome: 'created', accountId: kept.accountId },
    });
    // Closed again, so the next enquiry makes a lead of its own.
    await asMigrator(
      (m) => m`update opportunities set state = 'lost' where account_id = ${kept.accountId}
                  and pipeline_id = ${ROOFTOP.id}`,
    );
    const apart = await during(unmergeCustomers, {
      entityId: ENTITY,
      mergeId: (joined.answer as { id: string }).id,
    });
    expect(apart.second).toMatchObject({
      status: 'fulfilled',
      value: { outcome: 'created', accountId: away.accountId },
    });
    const [closed] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from opportunities o join accounts a on a.id = o.account_id
         where a.archived_at is not null and o.account_id in (${kept.accountId}, ${away.accountId})`,
    );
    expect(closed?.n).toBe(0);
  });

  it('gives the lead to the Sales Team Lead as routed work when no caller is present', async () => {
    await onlyPresent();
    const out = await run<LeadIngestResultDto>(workers(), ingestLead, lead());
    expect(out.assignedTo).toBe('team_lead');
    const [owner] = await asMigrator(
      (m) => m<{ role: string }[]>`
        select r.key as role from user_entity_roles uer join roles r on r.id = uer.role_id
         where uer.user_id = ${out.ownerId} and uer.entity_id = ${ENTITY}`,
    );
    expect(owner?.role).toBe('sales_team_lead');
    expect(teamLeadId).toBeTruthy();
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events
         where type = 'crm.enquiry.routed' and payload_json ->> 'accountId' = ${out.accountId}`,
    );
    expect(events).toEqual([
      {
        type: 'crm.enquiry.routed',
        payload_json: { v: 1, assigneeId: out.ownerId, accountId: out.accountId },
      },
    ]);
  });

  it('leaves the lead unassigned with no caller and no Sales Team Lead, and Integration health lists it', async () => {
    await onlyPresent();
    // Every Sales Team Lead of the company is away from work for this case only.
    const leads = await asMigrator(
      (m) => m<{ id: string }[]>`
        select u.id from users u
          join user_entity_roles uer on uer.user_id = u.id and uer.entity_id = ${ENTITY}
          join roles r on r.id = uer.role_id and r.key = 'sales_team_lead'
         where u.status = 'active'`,
    );
    const ids = leads.map((l) => l.id);
    await asMigrator((m) => m`update users set status = 'suspended' where id = any(${ids})`);
    try {
      const out = await run<LeadIngestResultDto>(
        workers(),
        ingestLead,
        lead({ channel: 'website' }),
      );
      expect(out).toMatchObject({ outcome: 'created', ownerId: null, assignedTo: 'unassigned' });
      const listed = await asPrincipal(exec, (ctx) => listUnownedIngestLeads(ctx));
      expect(listed.items.find((i) => i.id === out.leadId)).toMatchObject({
        entityId: ENTITY,
        accountId: out.accountId,
        channel: 'website',
      });
      expect(listed.total).toBeGreaterThanOrEqual(1);
      // A lead typed in by a person is never listed, nor one that has an owner.
      expect(listed.items.every((i) => i.channel !== 'manual')).toBe(true);
      // Another company's Executive sees none of this company's.
      const elsewhere = await asPrincipal(execElsewhere, (ctx) => listUnownedIngestLeads(ctx));
      expect(elsewhere.items.find((i) => i.id === out.leadId)).toBeUndefined();
    } finally {
      await asMigrator((m) => m`update users set status = 'active' where id = any(${ids})`);
    }
  });

  it('names a WhatsApp customer who came with no name plainly, and cuts a long message', async () => {
    await onlyPresent(callerA.id);
    const out = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({
        channel: 'whatsapp',
        contact: { phone: testPhone() },
        message: `  ${'Pump chahiye. '.repeat(200)}  `,
      }),
    );
    const [contact] = await asMigrator(
      (m) => m<{ name: string }[]>`select name from contacts where id = ${out.contactId}`,
    );
    expect(contact?.name).toBe(UNNAMED_CUSTOMER_NAMES.whatsapp);
    const [note] = await asMigrator(
      (m) => m<{ body: string }[]>`
        select body from activities where account_id = ${out.accountId} and type = 'note'`,
    );
    expect(note?.body).toHaveLength(MESSAGE_MAX);
    // A form's lead still needs a name, and an empty message is none.
    expect(
      await refusal(run(workers(), ingestLead, lead({ contact: { phone: testPhone() } }))),
    ).toMatchObject({ code: 'validation_failed' });
    const blank = await run<LeadIngestResultDto>(workers(), ingestLead, lead({ message: '   ' }));
    const [notes] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from activities where account_id = ${blank.accountId} and type = 'note'`,
    );
    expect(notes?.n).toBe(0);
  });

  it('gives two leads arriving at the same moment to two level callers, one each', async () => {
    await onlyPresent(callerA.id, callerB.id);
    await asMigrator(
      (m) => m`update opportunities set state = 'lost'
                where owner_id in (${callerA.id}, ${callerB.id}) and state = 'open'`,
    );
    const both = await Promise.all([
      run<LeadIngestResultDto>(workers(), ingestLead, lead()),
      run<LeadIngestResultDto>(workers(), ingestLead, lead()),
    ]);
    expect(new Set(both.map((b) => b.ownerId))).toEqual(new Set([callerA.id, callerB.id]));
  });

  it('lands a lead on its connected source, and refuses a source of another company', async () => {
    await onlyPresent(callerA.id);
    const source = await run<IngestSourceDto>(exec, setIngestSource, {
      entityId: ENTITY,
      provider: 'google_leadform',
      externalId: `form-${newId()}`,
      name: 'Rooftop form',
      pipelineId: ROOFTOP.id,
      fieldMap: { FULL_NAME: 'fullName', PHONE_NUMBER: 'phone' },
      consent: null,
    });
    const out = await run<LeadIngestResultDto>(
      workers(),
      ingestLead,
      lead({ channel: 'google_ads', pipelineKey: undefined, sourceId: source.id }),
    );
    const [row] = await asMigrator(
      (m) => m<{ pipeline: string }[]>`
        select pipeline_id as pipeline from opportunities where id = ${out.leadId}`,
    );
    expect(row?.pipeline).toBe(ROOFTOP.id);
    expect(
      await refusal(
        run(
          workers([1]),
          ingestLead,
          lead({ entityId: 1, pipelineKey: undefined, sourceId: source.id }),
        ),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'lead_source_missing' });
  });

  it("notes a website's last lead by the website, never on a line's or another company's source", async () => {
    await onlyPresent(callerA.id);
    const website = (who: Principal, entityId: number) =>
      run<IngestSourceDto>(who, setIngestSource, {
        entityId,
        provider: 'website',
        externalId: `site-${newId()}.example`,
        name: 'Website',
        pipelineId: PUMPS.id,
        fieldMap: {},
        consent: null,
      });
    const [own, gone, theirs] = [
      await website(exec, ENTITY),
      await website(exec, ENTITY),
      await website(execElsewhere, 1),
    ];
    await run(exec, archiveIngestSource, { entityId: ENTITY, sourceId: gone.id });
    const noted = async () => {
      const rows = await asMigrator(
        (m) => m<{ id: string }[]>`
          select id from ingest_sources
           where id in (${own.id}, ${gone.id}, ${theirs.id}) and last_lead_at is not null`,
      );
      return rows.map((r) => r.id);
    };
    const from = (siteId: string, over: Record<string, unknown> = {}) =>
      run<LeadIngestResultDto>(
        // A caller that acts for both companies, so that the lead's own company decides.
        workers([1, ENTITY]),
        ingestLead,
        lead({ channel: 'website', siteId, ...over }),
      );

    // Another company's website and one disconnected meanwhile: the lead is taken, nothing noted.
    expect((await from(theirs.id)).outcome).toBe('created');
    expect((await from(gone.id)).outcome).toBe('created');
    expect(await noted()).toEqual([]);

    // The mark is the lead's: a lead that is refused leaves none.
    await expect(from(own.id, { pipelineKey: 'no_such_line' })).rejects.toThrow();
    expect(await noted()).toEqual([]);

    expect((await from(own.id, { pipelineKey: 'residential_rooftop' })).outcome).toBe('created');
    expect(await noted()).toEqual([own.id]);
  });
});

describe('crm.source.record_questions', () => {
  it("is 'forbidden' to every person, and to the platform for another company", async () => {
    const input = { entityId: ENTITY, sourceId: newId(), questions: [] };
    expect(await refusal(run(exec, recordSourceQuestions, input))).toMatchObject({
      code: 'forbidden',
    });
    expect(await refusal(run(workers([1]), recordSourceQuestions, input))).toMatchObject({
      code: 'forbidden',
    });
  });

  it("records a form's questions for the preview, keys and labels only", async () => {
    const source = await run<IngestSourceDto>(exec, setIngestSource, {
      entityId: ENTITY,
      provider: 'google_leadform',
      externalId: `questions-${newId()}`,
      name: 'Questions form',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: null,
    });
    const questions = [
      { key: 'FULL_NAME', label: 'Full Name' },
      { key: 'PHONE_NUMBER', label: null },
    ];
    expect(
      await run(workers(), recordSourceQuestions, {
        entityId: ENTITY,
        sourceId: source.id,
        questions,
      }),
    ).toEqual({ recorded: true });
    const [row] = await asMigrator(
      (m) => m<{ q: unknown; at: Date | null }[]>`
        select last_questions_json as q, last_lead_at as at from ingest_sources where id = ${source.id}`,
    );
    expect(row?.q).toEqual(questions);
    expect(row?.at).not.toBeNull();
  });
});

describe('crm.lead.qualification.set', () => {
  it("is 'forbidden' without crm.lead.write, and to another company's caller", async () => {
    const accounts = await createTestPrincipal('accounts', [ENTITY]);
    const input = { entityId: ENTITY, opportunityId: newId(), facts: { pumpDepthFt: 90 } };
    expect(await refusal(run(accounts, setLeadQualification, input))).toMatchObject({
      code: 'forbidden',
    });
    const elsewhere = await createTestPrincipal('tele_caller_cc', [1]);
    expect(await refusal(run(elsewhere, setLeadQualification, input))).toMatchObject({
      code: 'forbidden',
    });
  });

  it('records, changes and clears the facts, and a stage may then require them', async () => {
    const made = await run<{ id: string; stageId: string }>(callerA, createLead, {
      entityId: ENTITY,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Bhanwar Singh', phone: testPhone() },
      account: { type: 'farm' },
    });
    const set = (facts: Record<string, unknown>) =>
      run<LeadQualificationDto>(callerA, setLeadQualification, {
        entityId: ENTITY,
        opportunityId: made.id,
        facts,
      });
    expect(await set({ pumpDepthFt: 150, monthlyBillRupees: 2400 })).toMatchObject({
      pumpDepthFt: 150,
      monthlyBillRupees: 2400,
      requiredHp: null,
    });
    expect(await set({ pumpDepthFt: null, requiredHp: 5 })).toMatchObject({
      pumpDepthFt: null,
      requiredHp: 5,
      monthlyBillRupees: 2400,
    });
    // Another caller of the company may not write the lead.
    expect(
      await refusal(
        run(callerB, setLeadQualification, {
          entityId: ENTITY,
          opportunityId: made.id,
          facts: { pumpDepthFt: 10 },
        }),
      ),
    ).toMatchObject({ code: 'not_found' });

    // A stage that requires the pump depth holds the lead until it is recorded.
    const stages = await asMigrator(
      (m) => m<{ id: string; key: string }[]>`
        select id, key from pipeline_stages where pipeline_id = ${PUMPS.id} and archived_at is null
         order by position`,
    );
    const first = stages[0];
    const next = stages[1];
    if (!first || !next) throw new Error('the seeded stages are missing');
    expect(first.id).toBe(made.stageId);
    const groupExec = await createTestPrincipal('executive');
    await run(groupExec, updateStage, { stageId: first.id, requiredFields: ['pumpDepthFt'] });
    try {
      expect(
        await refusal(
          run(callerA, moveOpportunityStage, {
            entityId: ENTITY,
            opportunityId: made.id,
            stageId: next.id,
          }),
        ),
      ).toMatchObject({ reason: 'stage_fields_missing' });
      await set({ pumpDepthFt: 130 });
      expect(
        await run(callerA, moveOpportunityStage, {
          entityId: ENTITY,
          opportunityId: made.id,
          stageId: next.id,
        }),
      ).toMatchObject({ stageId: next.id });
    } finally {
      await run(groupExec, updateStage, { stageId: first.id, requiredFields: [] });
    }
  });
});

/** What a form opened on this source holds. */
const openedOf = ({ name, pipelineId, fieldMap, consent, pageTokenSet }: IngestSourceDto) => ({
  name,
  pipelineId,
  fieldMap,
  consent,
  pageTokenSet,
});

describe('crm.source.set and crm.source.archive', () => {
  const source = (overrides: Record<string, unknown> = {}) => ({
    entityId: ENTITY,
    provider: 'meta_leadgen',
    externalId: `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`,
    name: 'Pumps form',
    pipelineId: PUMPS.id,
    fieldMap: { full_name: 'fullName', phone_number: 'phone', borewell_depth: 'pumpDepthFt' },
    consent: {
      questionKey: 'agree_to_calls',
      textVersion: 'v3',
      channels: ['call'],
      purpose: 'service',
    },
    ...overrides,
  });

  it("is 'forbidden' to a General Manager and a caller, and refused to every agent", async () => {
    for (const who of [gm, callerA]) {
      expect(await refusal(run(who, setIngestSource, source()))).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await refusal(run(principalFor('agent:triage', [ENTITY]), setIngestSource, source())),
    ).toMatchObject({ code: 'forbidden', reason: 'people_only' });
  });

  it("refuses another company's Executive", async () => {
    expect(await refusal(run(execElsewhere, setIngestSource, source()))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await refusal(
        run(execElsewhere, archiveIngestSource, { entityId: ENTITY, sourceId: newId() }),
      ),
    ).toMatchObject({ code: 'forbidden' });
  });

  it("is 'forbidden' to archive for a General Manager", async () => {
    expect(
      await refusal(run(gm, archiveIngestSource, { entityId: ENTITY, sourceId: newId() })),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('connects a form with its sealed Page token, changes it, refuses a second company, and archives it', async () => {
    const token = `EAAG${randomBytes(24).toString('base64url')}`;
    const made = await run<IngestSourceDto>(exec, setIngestSource, source({ pageToken: token }));
    expect(made).toMatchObject({ provider: 'meta_leadgen', pageTokenSet: true, archivedAt: null });

    // The platform finds the form and opens its token; nobody else reads it.
    const [found] = (await asPrincipal(workers(), (ctx) =>
      ctx.tx.execute(sql`select source_id, entity_id, pipeline_key, has_page_token
                           from app.ingest_source('meta_leadgen', ${made.externalId})`),
    )) as unknown as Record<string, unknown>[];
    expect(found).toEqual({
      source_id: made.id,
      entity_id: ENTITY,
      pipeline_key: 'farmer_pumps',
      has_page_token: true,
    });
    const [sealed] = (await asPrincipal(workers(), (ctx) =>
      ctx.tx.execute(sql`select app.ingest_source_token(${made.id}::uuid) as token`),
    )) as unknown as { token: Parameters<typeof cipher.decrypt>[0] }[];
    if (!sealed) throw new Error('no token');
    expect(
      await cipher.decrypt(sealed.token, {
        table: 'ingest_sources',
        column: 'page_token_sealed',
        entityId: ENTITY,
        rowId: made.id,
      }),
    ).toBe(token);
    const audited = await asMigrator(
      (m) => m<{ text: string }[]>`
        select coalesce(input_json::text, '') || coalesce(after_json::text, '') as text
          from audit_logs where aggregate_id = ${made.id}`,
    );
    expect(audited.length).toBeGreaterThan(0);
    for (const row of audited) expect(row.text).not.toContain(token.slice(4, 20));

    const changed = await run<IngestSourceDto>(
      exec,
      setIngestSource,
      source({
        sourceId: made.id,
        opened: openedOf(made),
        externalId: made.externalId,
        name: 'Pumps form, Rabi',
      }),
    );
    expect(changed).toMatchObject({ name: 'Pumps form, Rabi', pageTokenSet: true });
    expect(
      await refusal(
        run(
          exec,
          setIngestSource,
          source({ sourceId: made.id, opened: openedOf(changed), externalId: '123456789' }),
        ),
      ),
    ).toMatchObject({ reason: 'lead_source_fixed' });
    const otherExec = await createTestPrincipal('executive', [3]);
    expect(
      await refusal(
        run(otherExec, setIngestSource, source({ entityId: 3, externalId: made.externalId })),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'lead_source_taken' });

    const archived = await run<IngestSourceDto>(exec, archiveIngestSource, {
      entityId: ENTITY,
      sourceId: made.id,
    });
    expect(archived.archivedAt).not.toBeNull();
    const after = (await asPrincipal(workers(), (ctx) =>
      ctx.tx.execute(
        sql`select source_id from app.ingest_source('meta_leadgen', ${made.externalId})`,
      ),
    )) as unknown as unknown[];
    expect(after).toEqual([]);
    expect(
      await refusal(run(exec, archiveIngestSource, { entityId: ENTITY, sourceId: made.id })),
    ).toMatchObject({ reason: 'lead_source_missing' });
  });

  it('refuses a pipeline the company is not offered', async () => {
    expect(
      await refusal(
        run(
          exec,
          setIngestSource,
          source({ provider: 'website', pipelineId: newId(), consent: null }),
        ),
      ),
    ).toMatchObject({ reason: 'lead_pipeline_missing' });
  });
});

describe('the leads that waited for a form', () => {
  const COMPLETE = { FULL_NAME: 'fullName', PHONE_NUMBER: 'phone' };
  const form = (externalId: string, overrides: Record<string, unknown> = {}) => ({
    entityId: ENTITY,
    provider: 'google_leadform',
    externalId,
    name: 'Waiting form',
    pipelineId: PUMPS.id,
    fieldMap: COMPLETE,
    consent: null,
    ...overrides,
  });
  // Digits, few enough for a JSON number to hold them.
  const formId = () => `${String(Date.now())}${String(Math.floor(Math.random() * 90) + 10)}`;

  /** A message set aside, as the platform leaves it: `code`, filed under a company or under none. */
  async function setAside(
    provider: 'google_leadform' | 'meta_leadgen',
    payload: unknown,
    code = 'form_unmapped',
    entityId: number | null = null,
  ): Promise<string> {
    const eventId = newId();
    const { inboxId } = await storeWebhookDelivery(
      provider,
      eventId,
      payload,
      createHash('sha256').update(eventId).digest('hex'),
    );
    const claimed = await run<{ lease: string }>(workers([]), claimWebhook, { inboxId });
    await run(workers([]), markWebhook, {
      inboxId,
      lease: claimed.lease,
      outcome: 'failed',
      errorCode: code,
      entityId,
    });
    return inboxId;
  }
  const google = (id: string, code?: string, entityId?: number | null) =>
    setAside('google_leadform', { form_id: Number(id), lead_id: newId() }, code, entityId);
  const facebook = (ids: readonly string[], code?: string, entityId?: number | null) =>
    setAside(
      'meta_leadgen',
      {
        object: 'page',
        entry: [{ changes: ids.map((id) => ({ field: 'leadgen', value: { form_id: id } })) }],
      },
      code,
      entityId,
    );
  /** Where a message stands. */
  async function standing(id: string): Promise<'waiting' | 'set aside' | 'handled'> {
    const [row] = await asMigrator(
      (m) => m<{ failed: boolean; done: boolean }[]>`
        select failed_at is not null as failed, processed_at is not null as done
          from webhook_inbox where id = ${id}`,
    );
    return row?.done === true ? 'handled' : row?.failed === true ? 'set aside' : 'waiting';
  }

  it('are put back to be read in the act that connects it, oldest first, and no others', async () => {
    const id = formId();
    const first = await google(id);
    const second = await google(id);
    const elsewhere = await google(formId());
    // The same id at another provider is another form.
    const other = await facebook([id]);
    // A failure that connecting the form does not mend stays for Process again.
    const broken = await google(id, 'payload_unreadable');
    // One filed under another company is that company's.
    const theirs = await google(id);
    await asMigrator((m) => m`update webhook_inbox set entity_id = 1 where id = ${theirs}`);
    const saved = await run<SavedIngestSourceDto>(exec, setIngestSource, form(id));
    expect(saved.readAgain).toEqual([first, second]);
    for (const mine of [first, second]) expect(await standing(mine)).toBe('waiting');
    for (const not of [elsewhere, other, broken, theirs]) {
      expect(await standing(not)).toBe('set aside');
    }
    // The Activity log says how many, and holds no id and no message.
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where aggregate_id = ${saved.id} and command = 'crm.source.set'`,
    );
    expect(row?.after).toMatchObject({ messagesReadAgain: 2 });
    expect(JSON.stringify(row?.after)).not.toContain(first);
  });

  it('are put back once by a second press, and by the same press repeated', async () => {
    const id = formId();
    const waited = await google(id);
    const input = form(id);
    const press = newId();
    const one = await run<SavedIngestSourceDto>(exec, setIngestSource, input, press);
    expect(one.readAgain).toEqual([waited]);
    // The same press, its answer lost: the same answer, and nothing done again.
    expect(await run<SavedIngestSourceDto>(exec, setIngestSource, input, press)).toEqual(one);
    const attempts = async () =>
      (
        await asMigrator(
          (m) => m<{ n: number }[]>`
            select count(*)::int as n from audit_logs
             where aggregate_id = ${one.id} and command = 'crm.source.set' and outcome = 'ok'`,
        )
      )[0]?.n;
    expect(await attempts()).toBe(1);
    // A second save finds nothing set aside: it is waiting to be read already.
    const again = await run<SavedIngestSourceDto>(
      exec,
      setIngestSource,
      form(id, { sourceId: one.id, opened: openedOf(one) }),
    );
    expect(again.readAgain).toEqual([]);
    expect(await standing(waited)).toBe('waiting');
  });

  it('are put back by what this save mends: the questions, or the Page access', async () => {
    const id = formId();
    const base = form(id, { provider: 'meta_leadgen', fieldMap: { full_name: 'fullName' } });
    const made = await run<SavedIngestSourceDto>(exec, setIngestSource, base);
    const unmatched = await facebook([id], 'form_map_incomplete', ENTITY);
    const refused = await facebook([id], 'page_token_refused', ENTITY);
    // No mobile number is matched and no key was given: neither could be read.
    const same = await run<SavedIngestSourceDto>(exec, setIngestSource, {
      ...base,
      sourceId: made.id,
      opened: openedOf(made),
    });
    expect(same.readAgain).toEqual([]);
    const matched = await run<SavedIngestSourceDto>(exec, setIngestSource, {
      ...base,
      sourceId: made.id,
      opened: openedOf(made),
      fieldMap: { full_name: 'fullName', phone_number: 'phone' },
    });
    expect(matched.readAgain).toEqual([unmatched]);
    const opened = await run<SavedIngestSourceDto>(exec, setIngestSource, {
      ...base,
      sourceId: made.id,
      opened: openedOf(matched),
      pageToken: `EAAG${'x'.repeat(24)}`,
    });
    expect(opened.readAgain).toEqual([refused]);
  });

  it('stay as they are when the save is refused', async () => {
    const id = formId();
    const waited = await google(id);
    await run(
      await createTestPrincipal('executive', [3]),
      setIngestSource,
      form(id, { entityId: 3 }),
    );
    // Company 3 has the form now, so company 2's save is refused, and changes nothing.
    const late = await google(id, 'form_map_incomplete', 3);
    expect(await refusal(run(exec, setIngestSource, form(id)))).toMatchObject({
      reason: 'lead_source_taken',
    });
    expect(await standing(waited)).toBe('waiting');
    expect(await standing(late)).toBe('set aside');
  });

  it('are counted by what became of each, by the leads in it, for the form’s own company', async () => {
    const id = formId();
    const other = formId();
    const ids = [
      await facebook([id, id, other]),
      await facebook([id]),
      await facebook([id]),
      await facebook([id]),
    ];
    const stranger = await facebook([other]);
    const saved = await run<SavedIngestSourceDto>(
      exec,
      setIngestSource,
      form(id, { provider: 'meta_leadgen' }),
    );
    expect(saved.readAgain).toEqual(ids);
    const settle = async (inboxId: string, outcome: string, errorCode: string | null) => {
      const claimed = await run<{ lease: string }>(workers([]), claimWebhook, { inboxId });
      await run(workers([]), markWebhook, {
        inboxId,
        lease: claimed.lease,
        outcome,
        errorCode,
        entityId: null,
      });
    };
    await settle(ids[0] ?? '', 'processed', null);
    await settle(ids[1] ?? '', 'processed', 'test_lead');
    await settle(ids[2] ?? '', 'failed', 'page_token_missing');
    const input = { entityId: ENTITY, sourceId: saved.id, inboxIds: [...ids, stranger] };
    const read = (who: Principal, what: unknown = input) =>
      asPrincipal(who, (ctx) => readWaitingLeads(ctx, what));
    // Two leads of this form in the first message; the third lead there is another form's.
    expect(await read(exec)).toEqual({
      cameIn: 2,
      tests: 1,
      setAside: 1,
      causes: ['page_access'],
      waiting: 1,
    });
    // Another company's Executive learns nothing, whichever company it names.
    expect(await refusal(read(execElsewhere))).toMatchObject({ code: 'forbidden' });
    expect(await read(execElsewhere, { ...input, entityId: 1 })).toMatchObject({
      cameIn: 0,
      setAside: 0,
      waiting: 0,
    });
    await expect(read(gm)).rejects.toThrow();
  });
});

describe('crm.ingest_key.create and crm.ingest_key.revoke', () => {
  it("is 'forbidden' to a General Manager, and to another company's Executive", async () => {
    const made = newIngestKey();
    const input = {
      entityId: ENTITY,
      label: 'Website',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: null,
    };
    expect(await refusal(run(gm, createIngestKey, input))).toMatchObject({ code: 'forbidden' });
    expect(await refusal(run(execElsewhere, createIngestKey, input))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await refusal(run(execElsewhere, revokeIngestKey, { entityId: ENTITY, keyId: newId() })),
    ).toMatchObject({ code: 'forbidden' });
  });

  it("ties a key to the company's own live website only", async () => {
    const site = await run<IngestSourceDto>(exec, setIngestSource, {
      entityId: ENTITY,
      provider: 'website',
      externalId: `Site-${testTag(8)}.Example`,
      name: 'Company site',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: { questionKey: 'agree', textVersion: 'v1', channels: ['call'], purpose: 'service' },
    });
    // A website's address is kept in small letters.
    expect(site.externalId).toBe(site.externalId.toLowerCase());
    const made = newIngestKey();
    const key = await run<IngestKeyDto>(exec, createIngestKey, {
      entityId: ENTITY,
      label: 'Site key',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: site.id,
    });
    expect(key.sourceId).toBe(site.id);
    const [found] = (await asPrincipal(workers([]), (ctx) =>
      ctx.tx.execute(
        sql`select source_id, consent_purpose from app.ingest_key_find(${made.keyHash})`,
      ),
    )) as unknown as { source_id: string; consent_purpose: string }[];
    expect(found).toEqual({ source_id: site.id, consent_purpose: 'service' });
    // A Google form, or another company's site, is no key's website.
    const form = await run<IngestSourceDto>(exec, setIngestSource, {
      entityId: ENTITY,
      provider: 'google_leadform',
      externalId: `form-${newId()}`,
      name: 'A form',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: null,
    });
    for (const sourceId of [form.id, newId()]) {
      const other = newIngestKey();
      expect(
        await refusal(
          run(exec, createIngestKey, {
            entityId: ENTITY,
            label: 'Wrong site',
            keyHash: other.keyHash,
            keyHint: other.keyHint,
            sourceId,
          }),
        ),
      ).toMatchObject({ code: 'validation_failed', reason: 'lead_source_missing' });
    }
  });

  // I1 re-check N2: the two cases the comment above names and no case tried.
  it("takes no other company's live website for a key, even from an Executive of both", async () => {
    const both = await createTestPrincipal('executive', [1, ENTITY]);
    const theirs = await run<IngestSourceDto>(execElsewhere, setIngestSource, {
      entityId: 1,
      provider: 'website',
      externalId: `other-${testTag(8)}.example`,
      name: 'Another company site',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: null,
    });
    expect(theirs.archivedAt).toBeNull();
    const made = newIngestKey();
    expect(
      await refusal(
        run(both, createIngestKey, {
          entityId: ENTITY,
          label: 'Their site',
          keyHash: made.keyHash,
          keyHint: made.keyHint,
          sourceId: theirs.id,
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'lead_source_missing' });
  });

  it('finds no website for a key once its site is archived, and takes no new key for it', async () => {
    const site = await run<IngestSourceDto>(exec, setIngestSource, {
      entityId: ENTITY,
      provider: 'website',
      externalId: `gone-${testTag(8)}.example`,
      name: 'Old site',
      pipelineId: PUMPS.id,
      fieldMap: {},
      consent: { questionKey: 'agree', textVersion: 'v1', channels: ['call'], purpose: 'service' },
    });
    const made = newIngestKey();
    const key = await run<IngestKeyDto>(exec, createIngestKey, {
      entityId: ENTITY,
      label: 'Old site key',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: site.id,
    });
    await run(exec, archiveIngestSource, { entityId: ENTITY, sourceId: site.id });
    // The key still works for the company, without the archived site or its consent setting.
    const [found] = (await asPrincipal(workers([]), (ctx) =>
      ctx.tx.execute(
        sql`select key_id, source_id, consent_purpose from app.ingest_key_find(${made.keyHash})`,
      ),
    )) as unknown as { key_id: string; source_id: string | null; consent_purpose: string | null }[];
    expect(found).toEqual({ key_id: key.id, source_id: null, consent_purpose: null });
    const again = newIngestKey();
    expect(
      await refusal(
        run(exec, createIngestKey, {
          entityId: ENTITY,
          label: 'Old site again',
          keyHash: again.keyHash,
          keyHint: again.keyHint,
          sourceId: site.id,
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'lead_source_missing' });
  });

  it('stores only the hash, lets the platform find the key, and refuses it once revoked', async () => {
    const made = newIngestKey();
    const key = await run<IngestKeyDto>(exec, createIngestKey, {
      entityId: ENTITY,
      label: 'Company website',
      keyHash: made.keyHash,
      keyHint: made.keyHint,
      sourceId: null,
    });
    expect(key).toMatchObject({ label: 'Company website', keyHint: made.keyHint, revokedAt: null });
    const use = () =>
      asPrincipal(workers([]), (ctx) =>
        ctx.tx.execute(sql`select key_id, entity_id from app.ingest_key_find(${made.keyHash})`),
      ) as unknown as Promise<{ key_id: string; entity_id: number }[]>;
    expect(await use()).toEqual([{ key_id: key.id, entity_id: ENTITY }]);
    const audited = await asMigrator(
      (m) => m<{ text: string }[]>`
        select coalesce(input_json::text, '') || coalesce(after_json::text, '') as text
          from audit_logs where aggregate_id = ${key.id}`,
    );
    for (const row of audited) {
      expect(row.text).not.toContain(made.keyHash);
      expect(row.text).not.toContain(made.key);
    }

    const revoked = await run<IngestKeyDto>(exec, revokeIngestKey, {
      entityId: ENTITY,
      keyId: key.id,
    });
    expect(revoked.revokedAt).not.toBeNull();
    expect(await use()).toEqual([]);
    expect(
      await refusal(run(exec, revokeIngestKey, { entityId: ENTITY, keyId: key.id })),
    ).toMatchObject({ code: 'not_found', reason: 'ingest_key_missing' });
  });
});
