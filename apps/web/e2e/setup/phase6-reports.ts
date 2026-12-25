// The G6 shadow reports journey's rows (`e2e/phase6-reports.spec.ts`, docs/runs/phase6/
// g6-phase6-exit.md point 11), written by the seed on the host: in RCREF two customers with a lead
// each, a project of the first with its survey step and a crew, and in one week of July 2025 the
// Sizing & Quote agent's and the Project Orchestrator's suggestions recorded in Shadow, their runs,
// and what a person did after them (a quote with the same lines, a visit the same day with the same
// crew). Written once with fixed ids and kept (runs and actions are append-only), so a second seed
// changes nothing; no other journey reads or writes these customers or that week, so the reports
// opened at that week show the same figures whichever journeys ran first. The project and the quote
// are written as rows alone (no order behind the project, no price list behind the quote), with
// the database's triggers and references set aside for that one transaction. Nothing reaches a
// vendor.
import { AGENT_PRINCIPAL_IDS, ORCHESTRATOR_ACTION_TYPES } from '@shakti/contracts';
import { asMigrator, PIPELINE_SEED, stageId } from '@shakti/db/testing';
import { PHASE6_REPORTS } from '../phase6-reports-fixtures';

const ENTITY = PHASE6_REPORTS.company.entityId;
const SIZING = 'agent:sizing';
const ORCHESTRATOR = 'agent:orchestrator';
const QUOTE = 'sales.quote.create';

/** The journey's fixed ids: `01a6c0de-0000-7000-8000-0000000002NN`. */
const id = (n: number) => `01a6c0de-0000-7000-8000-0000000002${n.toString(16).padStart(2, '0')}`;
const IDS = {
  customers: [
    { contact: id(1), account: id(2), accountEntity: id(3), lead: id(4) },
    { contact: id(5), account: id(6), accountEntity: id(7), lead: id(8) },
  ],
  pump: id(9),
  cable: id(10),
  project: id(11),
  survey: id(12),
  crew: id(13),
  quote: id(14),
  quoteLines: [id(15), id(16)],
  slot: id(17),
} as const;

/** A moment of the journey's week in India: `day` 0 is Monday 7 July 2025. */
const at = (day: number, time: string) =>
  new Date(`2025-07-${String(7 + day).padStart(2, '0')}T${time}:00+05:30`).toISOString();

export async function ensurePhase6ReportsJourney(executiveId: string): Promise<void> {
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  const [first, second] = IDS.customers;
  await asMigrator(async (m) => {
    // The customers and their leads (the Executive's).
    for (const [i, c] of IDS.customers.entries()) {
      const name = PHASE6_REPORTS.customers[i] ?? '';
      await m`insert into contacts (id, name, created_by)
              values (${c.contact}, ${name}, ${executiveId}) on conflict do nothing`;
      await m`insert into accounts (id, type, name, created_by)
              values (${c.account}, 'farm', ${name}, ${executiveId}) on conflict do nothing`;
      await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
              values (${c.accountEntity}, ${c.account}, ${ENTITY}, ${executiveId}, ${executiveId})
              on conflict do nothing`;
      await m`insert into account_contacts (account_id, contact_id, role, created_by)
              values (${c.account}, ${c.contact}, 'owner', ${executiveId}) on conflict do nothing`;
      await m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                                         created_by, created_at)
              values (${c.lead}, ${ENTITY}, ${c.account}, ${pipeline.id}, ${stageId(1, 1)},
                      ${executiveId}, ${executiveId}, ${at(0, '09:00')})
              on conflict do nothing`;
    }
    await m`insert into items (id, sku, name, category, hsn, unit) values
              (${IDS.pump}, 'G6J-PUMP-5HP', ${PHASE6_REPORTS.items.pump}, 'pump', '8413', 'nos'),
              (${IDS.cable}, 'G6J-CABLE-4SQ', ${PHASE6_REPORTS.items.cable}, 'cable', '8544', 'metre')
            on conflict do nothing`;
    await m`insert into crews (id, entity_id, name, lead_id, created_by)
            values (${IDS.crew}, ${ENTITY}, ${PHASE6_REPORTS.crew}, ${executiveId}, ${executiveId})
            on conflict do nothing`;

    // What a person did, as rows alone: the first lead's quote with the agent's lines, and the
    // project of the first customer with a visit for its survey booked with the crew.
    await m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                                   price_list_id, scheme, place_of_supply_state, supply_kind,
                                   valid_until, state, subtotal, cgst, sgst, igst, tax_total,
                                   round_off, grand_total, created_at, created_by, updated_by)
        values (${IDS.quote}, ${ENTITY}, 'G6J/2025-26/0001', '2025-26', ${first.lead},
                ${first.account}, ${IDS.quote}, ${IDS.quote}, 'none', '08', 'intra',
                ${at(14, '11:00')}, 'draft', 0, 0, 0, 0, 0, 0, 0, ${at(0, '11:00')},
                ${executiveId}, ${executiveId})
        on conflict do nothing`;
      const lines = [
        { id: IDS.quoteLines[0], item: IDS.pump, name: PHASE6_REPORTS.items.pump, qty: '1' },
        { id: IDS.quoteLines[1], item: IDS.cable, name: PHASE6_REPORTS.items.cable, qty: '30' },
      ];
      for (const [i, line] of lines.entries()) {
        await tx`insert into quote_lines (id, entity_id, quote_id, position, item_id, sku, description,
                                          unit, qty, unit_price, taxable_value, cgst, sgst, igst,
                                          line_total, tax_rate_id, tax_rate_pct)
          values (${line.id}, ${ENTITY}, ${IDS.quote}, ${i + 1}, ${line.item}, ${`G6J-${String(i)}`},
                  ${line.name}, 'nos', ${line.qty}, 0, 0, 0, 0, 0, 0, ${IDS.quote}, 12)
          on conflict do nothing`;
      }
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                     scheme, flow, state, owner_id, created_at, state_changed_at,
                                     created_by)
        values (${IDS.project}, ${ENTITY}, ${PHASE6_REPORTS.projectNo}, '2025-26', ${IDS.project}, ${first.account},
                'farmer_pumps', 'none', 'standard', 'active', ${executiveId}, ${at(0, '09:30')},
                ${at(0, '09:30')}, ${executiveId})
        on conflict do nothing`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${IDS.survey}, ${ENTITY}, ${IDS.project}, 1, 'survey') on conflict do nothing`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, crew_id,
                                           starts_at, ends_at, state, proposed_by, created_at,
                                           created_by)
        values (${IDS.slot}, ${ENTITY}, ${IDS.project}, ${IDS.survey}, ${IDS.crew},
                ${at(2, '15:00')}, ${at(2, '17:00')}, 'proposed', ${executiveId},
                ${at(0, '12:30')}, ${executiveId})
        on conflict do nothing`;
    });

    // The agents' runs and their suggestions recorded in Shadow.
    const proposal = async (row: {
      run: number;
      agent: typeof SIZING | typeof ORCHESTRATOR;
      type: string;
      day: number;
      time: string;
      cost: number;
      filtered?: string;
      input?: Record<string, unknown>;
    }) => {
      const principal = AGENT_PRINCIPAL_IDS[row.agent];
      const outcome = row.filtered === undefined ? 'shadowed' : 'filtered';
      await m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, model,
                                      cost_paise, outcome, filter_reason, request_id, created_at)
              values (${id(row.run)}, ${ENTITY}, ${row.agent}, ${principal}, 'e2e_phase6_reports',
                      ${row.type}, 'claude-sonnet-5-5', ${row.cost}, ${outcome},
                      ${row.filtered ?? null}, ${`e2e-phase6-reports-${id(row.run)}`},
                      ${at(row.day, row.time)})
              on conflict do nothing`;
      if (row.input === undefined) return;
      await m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json,
                                         autonomy, state, created_at, created_by)
              values (${id(row.run + 1)}, ${ENTITY}, ${id(row.run)}, ${row.agent}, ${row.type},
                      ${m.json(row.input)}, 'shadow', 'shadowed', ${at(row.day, row.time)},
                      ${principal})
              on conflict do nothing`;
    };
    const quoteInput = (opportunityId: string) => ({
      entityId: ENTITY,
      opportunityId,
      scheme: 'none',
      lines: [
        { itemId: IDS.pump, qty: '1', worksContract: false },
        { itemId: IDS.cable, qty: '30', worksContract: false },
      ],
    });
    // The Sizing agent: a quote a person made with the same lines (agreed), one on the second lead
    // nobody has quoted yet (not known), and a run its checks refused: ₹10.00 on three runs over
    // the two leads.
    await proposal({
      run: 32,
      agent: SIZING,
      type: QUOTE,
      day: 0,
      time: '10:00',
      cost: 400,
      input: quoteInput(first.lead),
    });
    await proposal({
      run: 34,
      agent: SIZING,
      type: QUOTE,
      day: 1,
      time: '10:00',
      cost: 400,
      input: quoteInput(second.lead),
    });
    await proposal({
      run: 36,
      agent: SIZING,
      type: QUOTE,
      day: 1,
      time: '10:05',
      cost: 200,
      filtered: 'quantity_out_of_bounds',
    });
    // The Orchestrator: a survey visit the crew was booked for the same day (agreed), papers for the
    // survey nobody asked for yet (not known) and a late-step alert (nothing to compare).
    await proposal({
      run: 48,
      agent: ORCHESTRATOR,
      type: ORCHESTRATOR_ACTION_TYPES.visit,
      day: 0,
      time: '12:00',
      cost: 0,
      input: {
        entityId: ENTITY,
        projectId: IDS.project,
        milestoneId: IDS.survey,
        crewId: IDS.crew,
        startsAt: at(2, '10:00'),
        endsAt: at(2, '12:00'),
      },
    });
    await proposal({
      run: 50,
      agent: ORCHESTRATOR,
      type: ORCHESTRATOR_ACTION_TYPES.documents,
      day: 0,
      time: '12:05',
      cost: 0,
      input: { entityId: ENTITY, projectId: IDS.project, stepKey: 'survey' },
    });
    await proposal({
      run: 52,
      agent: ORCHESTRATOR,
      type: ORCHESTRATOR_ACTION_TYPES.sla,
      day: 0,
      time: '12:10',
      cost: 0,
      input: { entityId: ENTITY, projectId: IDS.project, milestoneId: IDS.survey },
    });
  });
}
