import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type WhatsAppMilestoneSent,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sendWhatsAppMilestone } from '../../src/commands/messaging/milestones';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// One lead, one person told (docs/runs/phase7/fu-lead-asker.md, point 6): two people of one customer,
// each with a chat, the one the lead does not name having written last. Every message about the
// lead's work, of an order, a dispatch, a visit and a handover, goes to the person it names. The
// rows of the work are written as the table owner. Every name and number here is made up.
const E = 4;
const RUN = testTag(8);
const MILESTONES = {
  order_confirmed: 2,
  dispatched: 2,
  visit_booked: 1,
  visit_reminder: 1,
  visit_cancelled: 1,
  installed: 1,
  handover_kit: 1,
} as const;
type Milestone = keyof typeof MILESTONES;

let manager: Principal;
let channelId: string;
let hub: string;

const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

beforeAll(async () => {
  const user = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
  manager = principalFor('project_manager', [E], { id: user.id });
  channelId = (await whatsappChannel(E)).channelId;
  hub = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [milestone, values] of Object.entries(MILESTONES)) {
        const id = newId();
        await tx`insert into whatsapp_templates (id, entity_id, name, label, category, status, params, created_by)
          values (${id}, ${E}, ${`flat_${milestone}_${RUN}`}, 'One person told', 'utility', 'approved',
                  ${tx.json(Array.from({ length: values }, (_, i) => `Value ${String(i + 1)}`))},
                  ${manager.id})`;
        await tx`insert into whatsapp_milestones (id, entity_id, milestone, template_id, created_by)
          values (${newId()}, ${E}, ${milestone}, ${id}, ${manager.id})
          on conflict (entity_id, milestone) do update set template_id = excluded.template_id, is_active = true`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator(
    (m) => m`delete from whatsapp_milestones where template_id in
      (select id from whatsapp_templates where name like ${`flat\\_%\\_${RUN}`})`,
  );
  // Of a store that does not exist: the list of what is on the road counts them and shows none.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from dispatches where from_warehouse_id = ${hub}`;
    }),
  );
  await closeDb();
});

interface Family {
  customer: WhatsAppCustomerFixture;
  /** The person the lead names, whose chat is the older one. */
  asker: string;
  askerChat: string;
  relativeChat: string;
}

const consents = (contactId: string) =>
  asMigrator(
    (
      m,
    ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
             values (${newId()}, ${contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'one-person-told',
                     now() - interval '1 day', ${manager.id})`,
  );

/** The Owner, who wrote last, and a relative of theirs, whom the lead names. */
async function family(options: { askerAgreed?: boolean } = {}): Promise<Family> {
  const customer = await whatsappCustomer(E);
  const f = { asker: newId(), askerChat: newId(), relativeChat: newId() };
  const phone = testPhone();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const by = customer.owner.id;
      await tx`insert into contacts (id, name, created_by) values (${f.asker}, 'One person told', ${by})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${customer.accountId}, ${f.asker}, 'family', ${by})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${f.asker}, ${`+91${phone}`}, true, ${by})`;
      await tx`update opportunities set contact_id = ${f.asker} where id = ${customer.opportunityId}`;
      for (const [id, waId, ago] of [
        [f.askerChat, `91${phone}`, '3 days'],
        [f.relativeChat, customer.waId, '1 hour'],
      ] as const) {
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, last_inbound_at, created_by)
          values (${id}, ${E}, ${channelId}, ${waId}, ${customer.accountId}, now() - ${ago}::interval, ${by})`;
      }
    }),
  );
  await consents(customer.contactId);
  if (options.askerAgreed !== false) await consents(f.asker);
  return { customer, ...f };
}

/** The confirmed order of the lead, its dispatch on the road, its project and a visit. */
async function work(of: Family, visit: 'confirmed' | 'cancelled') {
  const w = { order: newId(), dispatch: newId(), project: newId(), step: newId(), slot: newId() };
  const [engineer, file] = [
    (await createTestUser([{ entityId: E, roleKey: 'field_engineer' }])).id,
    newId(),
  ];
  const startsAt = new Date(Date.now() + 86_400_000);
  // Tomorrow at noon in India, whatever the hour now.
  const day = new Date(startsAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const at = new Date(`${day}T12:00:00+05:30`);
  const { accountId, opportunityId } = of.customer;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, opportunity_id, quote_id, account_type,
                 tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${w.order}, ${E}, ${`OT/SO/2098-99/${w.order.slice(-8)}`}, '2098-99', ${accountId}, ${opportunityId}, ${newId()},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                 consignment_value, departed_at, created_by)
        values (${w.dispatch}, ${E},
                (select coalesce(max(d.dispatch_no), 0) + 1 from dispatches d where d.entity_id = ${E}),
                'delivery', ${w.order}, ${hub}, 'in_transit', 0, now(), ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                 flow, state, owner_id, created_by)
        values (${w.project}, ${E}, ${`OT/PRJ/2098-99/${w.project.slice(-8)}`}, '2098-99', ${w.order}, ${accountId},
                'farmer_pumps', 'none', 'standard', 'active', ${manager.id}, ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
        values (${w.step}, ${E}, ${w.project}, 1, 'survey', 'open', null, null),
               (${newId()}, ${E}, ${w.project}, 2, 'install', 'done', now(), ${manager.id})`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                 state, proposed_by, confirmed_at, confirmed_by, cancel_reason, created_by)
        values (${w.slot}, ${E}, ${w.project}, ${w.step}, ${engineer}, ${at}, ${new Date(at.getTime() + 3_600_000)},
                ${visit}, ${manager.id}, ${visit === 'confirmed' ? new Date() : null},
                ${visit === 'confirmed' ? manager.id : null},
                ${visit === 'cancelled' ? 'The engineer is unwell' : null}, ${manager.id})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${file}, ${E}, 'handover_kit_pdf', 'handover', ${`handover/${file}`}, 'kit.pdf', 'application/pdf', 1,
                ${'b'.repeat(64)}, 'ready', ${manager.id})`;
      await tx`insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by, warranty_basis,
                 serials_registered, kit_requested_at, kit_file_id, kit_ready_at)
        values (${newId()}, ${E}, ${w.project}, now(), ${manager.id}, 'handover', 0, now(), ${file}, now())`;
    }),
  );
  return { ...w, engineer, at: at.toISOString() };
}
type Work = Awaited<ReturnType<typeof work>>;

const SUBJECT: Record<Milestone, (w: Work) => Record<string, unknown>> = {
  order_confirmed: (w) => ({ subjectKind: 'sales_order', subjectId: w.order }),
  dispatched: (w) => ({ subjectKind: 'dispatch', subjectId: w.dispatch }),
  visit_booked: (w) => ({
    subjectKind: 'project',
    subjectId: w.project,
    slotId: w.slot,
    visitAt: w.at,
    visitWho: `e:${w.engineer}`,
  }),
  visit_reminder: (w) => SUBJECT.visit_booked(w),
  visit_cancelled: (w) => ({
    subjectKind: 'project',
    subjectId: w.project,
    slotId: w.slot,
    visitTimes: [w.at],
  }),
  installed: (w) => ({ subjectKind: 'project', subjectId: w.project }),
  handover_kit: (w) => ({ subjectKind: 'project', subjectId: w.project }),
};

const send = (milestone: Milestone, w: Work): Promise<WhatsAppMilestoneSent> =>
  asPrincipal(workers(), (context) =>
    runCommand(
      sendWhatsAppMilestone,
      { context, audit, outbox, hosted: false },
      {
        entityId: E,
        milestone,
        values: Array.from({ length: MILESTONES[milestone] }, () => 'Said'),
        ...SUBJECT[milestone](w),
      },
    ),
  );

/** What the question before a cancel says of the project's visits. */
async function asked(w: Work): Promise<string | null> {
  const [row] = (await asPrincipal(manager, (ctx) =>
    ctx.tx.execute(
      sql`select app.visit_cancel_check(${E}::smallint, ${w.project}::uuid) as answer`,
    ),
  )) as unknown as { answer: string | null }[];
  return row?.answer ?? null;
}

describe('a message about a lead’s work goes to the person the lead names', () => {
  it.each(Object.keys(MILESTONES) as Milestone[])('%s', async (milestone) => {
    const of = await family();
    const w = await work(of, milestone === 'visit_cancelled' ? 'cancelled' : 'confirmed');
    expect(await send(milestone, w)).toMatchObject({ outcome: 'queued', threadId: of.askerChat });
  });

  it('and to whoever wrote last where the lead names nobody, or somebody without a chat', async () => {
    const nobody = await family();
    await asMigrator(
      (m) =>
        m`update opportunities set contact_id = null where id = ${nobody.customer.opportunityId}`,
    );
    const silent = await family();
    await asMigrator((m) => m`delete from whatsapp_threads where id = ${silent.askerChat}`);
    for (const of of [nobody, silent]) {
      const w = await work(of, 'confirmed');
      for (const milestone of ['order_confirmed', 'dispatched', 'installed'] as const) {
        expect(await send(milestone, w)).toMatchObject({
          outcome: 'queued',
          threadId: of.relativeChat,
        });
      }
    }
  });

  it('and to nobody else when that person never agreed, as the question before a cancel says', async () => {
    const of = await family({ askerAgreed: false });
    const w = await work(of, 'confirmed');
    expect(await asked(w)).toBe('no_consent');
    for (const milestone of Object.keys(MILESTONES) as Milestone[]) {
      if (milestone === 'visit_cancelled') continue;
      expect(await send(milestone, w)).toMatchObject({
        outcome: 'no_consent',
        threadId: of.askerChat,
      });
    }
    const agreed = await family();
    expect(await asked(await work(agreed, 'confirmed'))).toBe('queued');
  });
});
