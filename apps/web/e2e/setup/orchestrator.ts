// AG2's journey fixtures (`e2e/orchestrator.spec.ts`, docs/03-roadmap-appendix/phase6.md §5),
// written by the seed on the host, afresh each run, after the WhatsApp document journeys (whose
// approved `documents_requested` template of company 1 the documents request needs). In company 1,
// per journey project, one project of the Project Manager's with the five standard steps open,
// made twenty days ago, whose customer writes on WhatsApp and agreed to messages there. Its survey
// already has a visit proposed (on the journey's day, in the afternoon), so the project is in no
// visit queue: J5's and J9's journeys read company 1's queue, and a project waiting there changed
// their screens (the phone's visit form, 03-12-2026). A proposed visit does not stop the step's
// clock, which counts only confirmed ones. The Project Orchestrator's three action types are set to
// Needs approval in the company, and its three suggestions about the project (the installation's
// visit, the survey's papers, the late survey's alert) are recorded through `agents.run.record` as
// the agent, with no model. Fixed ids, so a run replaces the last; a suggestion an earlier run left
// open is closed first. Every name here is a test value for these journeys alone.
import { ORCHESTRATOR_ACTION_TYPES } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { agentPrincipal, executeCommand, recordAgentRun } from '@shakti/domain';
import { ORCHESTRATOR_JOURNEY, PROJECTS } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2ea';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const E = ORCHESTRATOR_JOURNEY.entityId;
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];
const AGENT = 'agent:orchestrator';
/** The journey project's ids: its project, and its survey (position 1) and installation (3). */
const projectOf = (p: number): string => id(0x0100 * (p + 1) + 0x0011);
const surveyOf = (p: number): string => id(0x0100 * (p + 1) + 0x0012);
const installOf = (p: number): string => id(0x0100 * (p + 1) + 0x0014);

/** Records the agent's suggestion of `actionType` about the project, as the agent. */
async function suggest(
  actionType: string,
  projectId: string,
  input: Record<string, unknown>,
  assigneeId: string | undefined,
): Promise<void> {
  await executeCommand(agentPrincipal(AGENT, E), { entityIds: [E] }, recordAgentRun, {
    entityId: E,
    agent: AGENT,
    purpose: 'project_orchestration',
    actionType,
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    costPaise: 0,
    durationMs: 1,
    ended: 'completed',
    proposal: {
      input: { entityId: E, projectId, ...input },
      subjectType: 'project',
      subjectId: projectId,
      ...(assigneeId === undefined ? {} : { assigneeId }),
    },
  });
}

/** Makes the Orchestrator's fixtures again and files its three suggestions per journey project. */
export async function ensureOrchestratorJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<void> {
  const like = `${P}%`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // An earlier run's suggestions still waiting are closed, so the inbox shows this run's.
      await tx`update inbox_items set state = 'done', done_at = now(), done_by = ${people.executive}
                where subject_type = 'project' and state = 'open'
                  and subject_id::text like ${like}`;
      await tx`delete from project_sla_alerts where project_id::text like ${like}`;
      await tx`delete from document_requests where project_id::text like ${like}`;
      await tx`delete from schedule_slots where project_id::text like ${like}`;
      await tx`delete from project_milestones where project_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      // A visit the journey confirmed was told to the customer on the chat.
      await tx`delete from whatsapp_milestone_sends
                where thread_id::text like ${like} or subject_id::text like ${like}`;
      await tx`alter table whatsapp_messages disable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_messages where thread_id::text like ${like}`;
      await tx`alter table whatsapp_messages enable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_threads where id::text like ${like}`;
      // The three action types ask for approval in the company.
      await tx`delete from agent_configs where agent = ${AGENT} and entity_id = ${E}
                and action_type = any(${Object.values(ORCHESTRATOR_ACTION_TYPES)})`;
      for (const [k, actionType] of Object.values(ORCHESTRATOR_ACTION_TYPES).entries()) {
        await tx`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
                 values (${id(0x0010 + k)}, ${AGENT}, ${actionType}, ${E}, 'needs_approval',
                         ${people.executive})`;
      }
      const [channel] = await tx<{ id: string }[]>`
        select id from entity_channels
         where entity_id = ${E} and channel = 'whatsapp' and is_active limit 1`;
      if (channel === undefined) throw new Error('company 1 has no WhatsApp number');
      for (const [p, project] of PROJECTS.entries()) {
        const customer = ORCHESTRATOR_JOURNEY.customers[project];
        const base = 0x0100 * (p + 1);
        const account = id(base);
        const contact = id(base + 1);
        const phone = id(base + 2);
        const thread = id(base + 3);
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${customer.name}, ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${account}, ${account}, ${E}, ${people.projectManager}, ${people.projectManager})
          on conflict (account_id, entity_id) do nothing`;
        await tx`insert into contacts (id, name, created_by)
          values (${contact}, ${customer.name}, ${people.projectManager}) on conflict (id) do nothing`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
          values (${phone}, ${contact}, ${customer.phone}, true, true, ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${people.projectManager}) on conflict do nothing`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${id(base + 4)}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'e2e',
                  now() - interval '30 days', ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, last_inbound_at, created_by)
          values (${thread}, ${E}, ${channel.id}, ${customer.phone.slice(1)}, ${account}, ${phone},
                  now() - interval '1 hour', ${people.projectManager})`;
        const order = id(base + 0x0010);
        const projectId = projectOf(p);
        const projectNo = ORCHESTRATOR_JOURNEY.project[project];
        const day = ORCHESTRATOR_JOURNEY.day[project];
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${E}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${account},
                  'farm', ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  now(), ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                   segment, scheme, flow, owner_id, created_at, state_changed_at, created_by)
          values (${projectId}, ${E}, ${projectNo}, '2098-99', ${order}, ${account},
                  'farmer_pumps', 'none', 'standard', ${people.projectManager},
                  now() - interval '20 days', now() - interval '20 days', ${people.projectManager})`;
        for (const [position, key] of STEPS.entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key)
            values (${id(base + 0x0012 + position)}, ${E}, ${projectId}, ${position + 1}, ${key})`;
        }
        // The survey's visit, proposed by the Project Manager and not confirmed.
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                   starts_at, ends_at, state, proposed_by, created_by)
          values (${id(base + 0x0020)}, ${E}, ${projectId}, ${surveyOf(p)},
                  ${people.fieldEngineer}, ${`${day}T14:00:00+05:30`}, ${`${day}T15:00:00+05:30`},
                  'proposed', ${people.projectManager}, ${people.projectManager})`;
      }
    }),
  );
  for (const [p, project] of PROJECTS.entries()) {
    const projectId = projectOf(p);
    const day = ORCHESTRATOR_JOURNEY.day[project];
    await suggest(
      ORCHESTRATOR_ACTION_TYPES.visit,
      projectId,
      {
        milestoneId: installOf(p),
        engineerId: people.fieldEngineer,
        crewId: null,
        startsAt: new Date(`${day}T10:00:00+05:30`).toISOString(),
        endsAt: new Date(`${day}T12:00:00+05:30`).toISOString(),
      },
      people.projectManager,
    );
    await suggest(
      ORCHESTRATOR_ACTION_TYPES.documents,
      projectId,
      { stepKey: 'survey' },
      people.projectManager,
    );
    await suggest(
      ORCHESTRATOR_ACTION_TYPES.sla,
      projectId,
      { milestoneId: surveyOf(p) },
      undefined,
    );
  }
}
