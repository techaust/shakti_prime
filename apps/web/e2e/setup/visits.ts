// J9's visit journey fixtures (`e2e/visits.spec.ts`, docs/03-roadmap-appendix/phase4.md §8.2),
// written by the seed on the host, afresh each run. In company 1, which has a WhatsApp number
// (whatsapp.ts): its `visit_booked` and `visit_cancelled` templates, approved as Meta's event would
// approve them and mapped as an Executive maps them; per journey project, a customer who writes on WhatsApp and agreed to
// messages there, a project of theirs with its five standard steps open and no visit (it waits
// in the queue), and a second project with a visit the WhatsApp assistant proposed from the time
// the customer picked of its offer on their chat, for the Field Engineer on the journey's day from
// 12:00 to 14:00 IST. Fixed ids, so a run replaces the last. Every name here is a test value for
// these journeys alone.
import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, principalFor, tierId } from '@shakti/db/testing';
import {
  executeCommand,
  recordInboundWhatsApp,
  recordWhatsAppTemplateStatus,
  registerWhatsAppTemplate,
  setWhatsAppMilestone,
} from '@shakti/domain';
import {
  PROJECTS,
  VISIT_JOURNEY,
  WHATSAPP,
  type ProjectName,
  type VisitJourneySeed,
} from '../support/users';

const P = '01990000-0000-7000-8000-0000e2e9';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const E = VISIT_JOURNEY.entityId;
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];
const scope = { entityIds: [E] };
const workers = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const waIdOf = (typed: string): string => `91${typed.replace(/\D/g, '')}`;

/** The company's template of a visit's message, registered, approved and mapped. */
async function ensureTemplate(
  executive: Principal,
  milestone: 'visit_booked' | 'visit_cancelled',
  { name, label }: { name: string; label: string },
  params: string[],
): Promise<void> {
  const made = await executeCommand(executive, scope, registerWhatsAppTemplate, {
    entityId: E,
    name,
    label,
    category: 'utility',
    params,
    buttons: [],
    header: 'none',
  });
  await executeCommand(workers, scope, recordWhatsAppTemplateStatus, {
    name,
    language: 'en',
    status: 'approved',
  });
  await executeCommand(executive, scope, setWhatsAppMilestone, {
    entityId: E,
    milestone,
    templateId: made.id,
    isActive: true,
  });
}

/** Makes the visit fixtures again and answers each project's chat. */
export async function ensureVisitJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<VisitJourneySeed> {
  const executive = principalFor('executive', [1, 2, 3, 4], { id: people.executive });
  await ensureTemplate(executive, 'visit_booked', VISIT_JOURNEY.template, [
    'Engineer',
    'Date and time',
  ]);
  await ensureTemplate(executive, 'visit_cancelled', VISIT_JOURNEY.cancelTemplate, [
    'Date and time',
  ]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from whatsapp_milestone_sends where subject_id in (${projects})`;
      await tx`delete from visit_offers where project_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
    }),
  );
  const threads = {} as Record<ProjectName, string>;
  for (const [i, project] of PROJECTS.entries()) {
    const base = 0x0100 * (i + 1);
    const [account, contact, phone, link, site] = [0, 1, 2, 3, 4].map((k) => id(base + k));
    if (!account || !contact || !phone || !link || !site) throw new Error('no fixture ids');
    const customer = VISIT_JOURNEY.customers[project];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by)
          values (${contact}, ${customer.name}, ${people.executive}) on conflict (id) do nothing`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
          values (${phone}, ${contact}, ${`+${waIdOf(customer.phone)}`}, true, true, ${people.executive})
          on conflict (id) do update set e164 = excluded.e164`;
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${customer.name}, ${people.executive}) on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${link}, ${account}, ${E}, ${people.executive}, ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${people.executive}) on conflict do nothing`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          select ${newId()}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'e2e', now(), ${people.executive}
           where not exists (select 1 from consents c where c.contact_id = ${contact}
                               and c.channel = 'whatsapp' and c.withdrawn_at is null)`;
        await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
          values (${site}, ${account}, 'borewell', ${VISIT_JOURNEY.village}, 'Jaipur', ${people.executive})
          on conflict (id) do nothing`;
      }),
    );
    const inbound = await executeCommand(workers, scope, recordInboundWhatsApp, {
      phoneNumberId: WHATSAPP.numbers[E].phoneNumberId,
      waId: waIdOf(customer.phone),
      providerMessageId: `wamid.e2e.${newId()}`,
      kind: 'text',
      body: 'Can your engineer come to see the field?',
      buttonPayload: null,
      sentAt: new Date().toISOString(),
      handledBy: 'people',
    });
    threads[project] = inbound.threadId;
    const day = VISIT_JOURNEY.day[project];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [k, projectNo] of [
          [0, VISIT_JOURNEY.waiting[project]],
          [1, VISIT_JOURNEY.picked[project]],
        ] as const) {
          const n = base + 0x0010 + k * 0x0020;
          const order = id(n);
          const projectId = id(n + 1);
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${order}, ${E}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${account}, 'farm',
                    ${site}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                    now(), ${people.executive}, ${people.executive})`;
          await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                     segment, scheme, flow, owner_id, created_by)
            values (${projectId}, ${E}, ${projectNo}, '2098-99', ${order}, ${account}, ${site},
                    'farmer_pumps', 'none', 'standard', ${people.projectManager}, ${people.projectManager})`;
          for (const [position, key] of STEPS.entries()) {
            await tx`insert into project_milestones (id, entity_id, project_id, position, key)
              values (${id(n + 2 + position)}, ${E}, ${projectId}, ${position + 1}, ${key})`;
          }
          if (k === 1) {
            // The assistant's offer on the customer's chat, and the visit their pick made.
            const concierge = AGENT_PRINCIPAL_IDS['agent:concierge'];
            const slot = id(n + 0x0010);
            const batch = id(n + 0x0011);
            await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                       starts_at, ends_at, state, proposed_by, created_by)
              values (${slot}, ${E}, ${projectId}, ${id(n + 2)}, ${people.fieldEngineer},
                      ${`${day}T12:00:00+05:30`}, ${`${day}T14:00:00+05:30`}, 'proposed',
                      ${concierge}, ${concierge})`;
            for (const [place, hour] of [
              [1, '12:00'],
              [2, '15:00'],
            ] as const) {
              const [h, mm] = hour.split(':').map(Number);
              const end = `${String((h ?? 0) + 2).padStart(2, '0')}:${String(mm ?? 0).padStart(2, '0')}`;
              await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id,
                         position, engineer_id, starts_at, ends_at, expires_at, chosen_at, slot_id,
                         created_by)
                values (${id(n + 0x0011 + place)}, ${E}, ${inbound.threadId}, ${projectId}, ${id(n + 2)},
                        ${batch}, ${place}, ${people.fieldEngineer}, ${`${day}T${hour}:00+05:30`},
                        ${`${day}T${end}:00+05:30`}, ${`${day}T00:00:00+05:30`},
                        ${place === 1 ? new Date() : null}, ${place === 1 ? slot : null}, ${concierge})`;
            }
          }
        }
      }),
    );
  }
  return { threads };
}
