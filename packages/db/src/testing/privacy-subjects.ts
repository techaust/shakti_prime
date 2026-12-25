// DP1b's coverage fixture (docs/runs/phase7/dp1b-privacy-coverage.md, point 2): a customer with
// one person and a lead, with one row in every table the privacy register classifies on the
// customer side, and an employee with one row in every staff-side table; a second customer and a
// second employee as controls. Written with the migrator connection; every row is new on each
// call (unique numbers come from a per-call tag and number). Values are test data, never copy.
import { AGENT_PRINCIPAL_IDS, newId } from '@shakti/contracts';
import type postgres from 'postgres';
import { ALL_ENTITY_IDS } from '../../seeds/entities';
import { PIPELINE_SEED, stageId } from '../../seeds/pipelines';
import { tierId } from '../../seeds/price-tiers';
import { roleId } from '../../seeds/roles';
import { asMigrator } from './index';
import { testPhone } from './phone';
import { testTag } from './tag';
import { testGstin } from './unique-numbers';

/** How the rows of one table are found: a SQL key over the alias `x`, and the rows made. */
export interface PrivacyFixtureRows {
  key: string;
  subject: string[];
  control: string[];
}

export interface PrivacyCustomer {
  accountId: string;
  contactId: string;
  phoneId: string;
  leadId: string;
  orderId: string;
  projectId: string;
  threadId: string;
  /** Text written into the customer's personal columns, which an erasure must remove. */
  marker: string;
  /** The rows made, by table (or `files:<purpose>`), each by its key. */
  rows: Record<string, string[]>;
  /** The masked copy of the paper sent and never filed, which the erasure removes. */
  intakeCopyFileId: string;
  /** A paper of company 2 for the same customer, which a case of company 1 never touches. */
  otherCompanyDocumentId: string;
}

export interface PrivacyEmployee {
  employeeId: string;
  userId: string;
  marker: string;
  rows: Record<string, string[]>;
}

export interface PrivacySubjectsFixture {
  owner: string;
  customer: PrivacyCustomer;
  controlCustomer: PrivacyCustomer;
  employee: PrivacyEmployee;
  controlEmployee: PrivacyEmployee;
  /** For each table, the key and the rows of the subject and the control, by side. */
  customerRows: Record<string, PrivacyFixtureRows>;
  staffRows: Record<string, PrivacyFixtureRows>;
}

/** The tables whose rows are named by something other than `id`. */
const ROW_KEYS: Record<string, string> = {
  account_contacts: "x.account_id::text || '/' || x.contact_id::text",
  lead_qualifications: 'x.opportunity_id::text',
  import_rows: "x.job_id::text || '/' || x.row_no::text",
  job_budgets: 'x.sales_order_id::text',
  referral_partners: 'x.account_id::text',
  idempotency_keys: "x.principal_id::text || '/' || x.key",
};

export function privacyRowKey(table: string): string {
  return ROW_KEYS[table] ?? 'x.id::text';
}

type Tx = postgres.TransactionSql;

const COPILOT = AGENT_PRINCIPAL_IDS['agent:copilot'];

/** The rows the fixture adds to a table. */
function add(rows: Record<string, string[]>, table: string, ...keys: string[]): void {
  (rows[table] ??= []).push(...keys);
}

/** A random 64-character hex string, as a checksum or a token's hash. */
function hex64(): string {
  return Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

/** A stored file of the purpose, ready. */
async function file(
  tx: Tx,
  rows: Record<string, string[]>,
  owner: string,
  purpose: string,
  options: { entityId?: number; accountId?: string; captured?: boolean; track?: boolean } = {},
): Promise<string> {
  const id = newId();
  const entityId = options.entityId ?? 1;
  const sha = hex64();
  await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                              status, created_by, account_id, captured_at, captured_lat, captured_lng,
                              captured_accuracy_m)
    values (${id}, ${entityId}, ${purpose}, 'memory', ${`${String(entityId)}/${purpose}/${id}.pdf`},
            'privacy fixture file', 'image/jpeg', 10, ${sha}, 'ready', ${owner},
            ${options.accountId ?? null},
            ${options.captured === true ? '2098-05-01T05:00:00Z' : null},
            ${options.captured === true ? 26.9124 : null}, ${options.captured === true ? 75.7873 : null},
            ${options.captured === true ? 8 : null})`;
  if (options.track !== false) add(rows, `files:${purpose}`, id);
  return id;
}

/** A user of the given company with a role, as the identity module writes one. */
async function user(tx: Tx, name: string, entityIds: readonly number[]): Promise<string> {
  const id = newId();
  await tx`insert into principals (id, kind, display_name) values (${id}, 'user', ${name})`;
  await tx`insert into users (id, name, email, phone, status)
    values (${id}, ${name}, ${`privacy-${id.slice(-12)}@shakti.test`}, ${`+91${testPhone()}`}, 'active')`;
  for (const entityId of entityIds) {
    await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
      values (${newId()}, ${id}, ${entityId}, ${roleId('field_engineer')})`;
  }
  return id;
}

interface Shared {
  owner: string;
  engineer: string;
  item: string;
  bin: string;
  hub: string;
  template: string;
  checklist: string;
  connector: string;
  lender: string;
  agentRun: string;
  priceList: string;
  channel: string;
  number: number;
  tag: string;
}

/** What a fixture's papers are numbered from. */
const testNumber = () => 100_000 + Math.floor(Math.random() * 800_000);

async function shared(tx: Tx): Promise<Shared> {
  const tag = testTag(8);
  const number = testNumber();
  const owner = await user(tx, `Privacy owner ${tag}`, ALL_ENTITY_IDS);
  const engineer = await user(tx, `Privacy engineer ${tag}`, [1]);
  const s: Shared = {
    owner,
    engineer,
    item: newId(),
    bin: newId(),
    hub: newId(),
    template: newId(),
    checklist: newId(),
    connector: newId(),
    lender: newId(),
    agentRun: newId(),
    priceList: newId(),
    channel: newId(),
    number,
    tag,
  };
  await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
    values (${s.item}, ${`PV-${tag}`}, 'privacy fixture pump', 'pump', '8413', 'nos', true)`;
  await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
    values (${s.hub}, ${`PV-${tag}`}, 'privacy fixture hub', 'godown', '08', '302001', ${owner})`;
  await tx`insert into bins (id, warehouse_id, code, kind, created_by)
    values (${s.bin}, ${s.hub}, ${`PV-${tag}`}, 'storage', ${owner})`;
  await tx`insert into project_flow_templates (id, entity_id, segment, version, steps_json, published_by)
    values (${s.template}, 1, 'commercial_epc', ${number},
            '[{"key": "survey", "title": "privacy step", "requires": []}]'::jsonb, ${owner})`;
  await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
    values (${s.checklist}, 1, 'commercial_epc', 'survey', ${number},
            '[{"key": "earthing", "label": "privacy item", "kind": "yes_no", "min": null, "max": null}]'::jsonb,
            ${owner})`;
  await tx`insert into principals (id, kind, display_name)
    values (${s.connector}, 'system', ${`privacy connector ${tag}`})`;
  await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
    values (${s.connector}, ${`privacy connector ${tag}`}, ${tx.json({ v: 1 })}, 'pv01', ${owner})`;
  await tx`insert into lenders (id, entity_id, name, created_by)
    values (${s.lender}, 1, ${`privacy lender ${tag}`}, ${owner})`;
  await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
    values (${s.agentRun}, 1, 'agent:copilot', ${COPILOT}, 'privacy fixture', 'crm.task.create', 'proposed',
            'privacy')`;
  await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
    values (${s.priceList}, ${tierId('dealer')}, 1, ${number}, '2090-01-01', now())`;
  const [channel] = await tx<{ id: string }[]>`
    select id from entity_channels where entity_id = 1 and channel = 'whatsapp' and is_active`;
  if (channel) {
    s.channel = channel.id;
  } else {
    await tx`insert into entity_channels (id, entity_id, channel, number_e164, provider_ref, created_by)
      values (${s.channel}, 1, 'whatsapp', '+919000000001', '109000000001', ${owner})`;
  }
  return s;
}

/**
 * A customer of company 1 (and known to company 2) with one person, a phone, a lead and a row in
 * every customer-side table: a dispatched order through a project with its survey, photos,
 * signature, papers, visits, subsidy, inspection and costs, a dispatch, a payment from Tally, a
 * reminder, a loan, a warranty claim, the person's chat and calls. With `secondPerson`, a second
 * person of the same customer with their own phone, chat, paper sent and visit times offered.
 * Without `partner`, the customer is no referral partner and has no commission: such a customer is
 * never merged into another.
 */
async function customer(
  tx: Tx,
  s: Shared,
  label: string,
  options: { secondPerson?: boolean; partner?: boolean } = {},
): Promise<
  PrivacyCustomer & {
    second?: { contactId: string; threadId: string; rows: Record<string, string[]> };
  }
> {
  const rows: Record<string, string[]> = {};
  const o = s.owner;
  const n = s.number + (label === 'control' ? 1 : 0) * 1000 + (options.secondPerson ? 2000 : 0);
  const marker = `Privacy ${label} ${s.tag} ${String(n)}`;
  const { gstin } = testGstin('08');
  const pipeline = PIPELINE_SEED[0]?.id ?? '';
  const ids = {
    account: newId(),
    contact: newId(),
    phone: newId(),
    lead: newId(),
    site: newId(),
    quote: newId(),
    order: newId(),
    project: newId(),
    step: newId(),
    thread: newId(),
    message: newId(),
    call: newId(),
    providerCall: newId(),
    agentAction: newId(),
    survey: newId(),
    request: newId(),
    document: newId(),
    application: newId(),
    gate: newId(),
    dispatch: newId(),
    voucher: newId(),
    link: newId(),
    milestone: newId(),
    claim: newId(),
    serial: newId(),
    commissionRule: newId(),
    commission: newId(),
    job: newId(),
    slot: newId(),
  };
  const e164 = `+91${testPhone()}`;
  const no = (kind: string) => `PV${s.tag}${String(n)}/${kind}/2098-99/0001`;

  // The customer, its person, phone, site and lead; the company 2 link.
  await tx`insert into accounts (id, type, name, gstin, created_by)
    values (${ids.account}, 'farm', ${marker}, ${gstin}, ${o})`;
  add(rows, 'accounts', ids.account);
  for (const entityId of [1, 2]) {
    const ae = newId();
    await tx`insert into account_entities (id, account_id, entity_id, created_by)
      values (${ae}, ${ids.account}, ${entityId}, ${o})`;
    add(rows, 'account_entities', ae);
  }
  await tx`insert into contacts (id, name, email, created_by)
    values (${ids.contact}, ${marker}, ${`privacy-${ids.contact.slice(-12)}@shakti.test`}, ${o})`;
  add(rows, 'contacts', ids.contact);
  await tx`insert into account_contacts (account_id, contact_id, role, created_by)
    values (${ids.account}, ${ids.contact}, 'owner', ${o})`;
  add(rows, 'account_contacts', `${ids.account}/${ids.contact}`);
  await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
    values (${ids.phone}, ${ids.contact}, ${e164}, true, true, ${o})`;
  add(rows, 'contact_phones', ids.phone);
  const consentEvidence = await file(tx, rows, o, 'consent_evidence');
  const consent = newId();
  await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at,
                                 created_by, evidence_file_id)
    values (${consent}, ${ids.contact}, 'call', 'service', 'walk_in_form', 'v1', now(), ${o},
            ${consentEvidence})`;
  add(rows, 'consents', consent);
  await tx`insert into customer_sites (id, account_id, type, address, village, pin, lat, lng, created_by)
    values (${ids.site}, ${ids.account}, 'rooftop', ${marker}, ${marker}, '302001', 26.91, 75.78, ${o})`;
  add(rows, 'customer_sites', ids.site);
  await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                                      campaign_json, created_by)
    values (${ids.lead}, 1, ${ids.account}, ${ids.site}, ${pipeline}, ${stageId(1, 1)},
            ${tx.json({ adName: marker })}, ${o})`;
  add(rows, 'opportunities', ids.lead);
  await tx`insert into lead_qualifications (opportunity_id, entity_id, monthly_bill_rupees,
                                            discom_consumer_no, updated_by)
    values (${ids.lead}, 1, 2400, ${`CN${String(n)}0042`}, ${o})`;
  add(rows, 'lead_qualifications', ids.lead);
  const sizing = newId();
  await tx`insert into sizings (id, entity_id, opportunity_id, site_id, kind, inputs_json, result_json,
                                in_bounds, reasons_json, engine_version, created_by)
    values (${sizing}, 1, ${ids.lead}, ${ids.site}, 'rooftop', ${tx.json({ note: marker })}, '{}'::jsonb,
            true, '[]'::jsonb, 'privacy', ${o})`;
  add(rows, 'sizings', sizing);
  const note = newId();
  await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
    values (${note}, 1, ${ids.account}, 'note', ${o}, ${marker})`;
  add(rows, 'activities', note);
  const task = newId();
  await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, title, due_at,
                              created_by)
    values (${task}, 1, ${ids.lead}, ${ids.account}, ${o}, 'callback', ${marker}, now(), ${o})`;
  add(rows, 'tasks', task);
  // What an assistant suggested, still open, and one a person changed and accepted: every key that
  // holds words (`ASSISTANT_WORDS`), in both columns.
  const words = { body: marker, facts: { discomConsumerNo: marker }, note: marker, title: marker };
  const decided = newId();
  await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy,
                                      state, edited, decided_input_json, decided_by, decided_at, created_by)
    values (${ids.agentAction}, 1, ${s.agentRun}, 'agent:copilot', 'crm.task.create',
            ${tx.json({ opportunityId: ids.lead, ...words })}, 'suggest', 'proposed',
            false, null, null, null, ${COPILOT}),
           (${decided}, 1, ${s.agentRun}, 'agent:copilot', 'crm.task.create',
            ${tx.json({ opportunityId: ids.lead, ...words })}, 'needs_approval', 'approved',
            true, ${tx.json({ opportunityId: ids.lead, ...words })}, ${o}, now(), ${COPILOT})`;
  add(rows, 'agent_actions', ids.agentAction, decided);
  const inbox = newId();
  await tx`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, note,
                                    created_by)
    values (${inbox}, 1, 'routed_work', ${o}, 'opportunity', ${ids.lead}, ${marker}, ${o})`;
  add(rows, 'inbox_items', inbox);
  const run = newId();
  await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
    values (${run}, 1, 'agent:copilot', ${COPILOT}, 'privacy fixture', 'crm.task.create', 'proposed',
            'privacy')`;
  const trace = newId();
  await tx`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id, calls_json)
    values (${trace}, 1, ${run}, 'agent:copilot', 'opportunity', ${ids.lead},
            ${tx.json([{ prompt: marker }])})`;
  add(rows, 'agent_run_traces', trace);

  // The chat with the person: a message they sent with a photo, a button they pressed, a video
  // that was not kept, a template we sent them; and the calls to them.
  await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                         opportunity_id, created_by)
    values (${ids.thread}, 1, ${s.channel}, ${e164.slice(1)}, ${ids.account}, ${ids.phone}, ${ids.lead}, ${o})`;
  add(rows, 'whatsapp_threads', ids.thread);
  const media = await file(tx, rows, o, 'whatsapp_media');
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                          body_masked, file_id)
    values (${ids.message}, 1, ${ids.thread}, 'inbound', 'media', ${`wamid.privacy.${ids.message}`},
            ${marker}, ${media})`;
  const [pressed, unkept, told] = [newId(), newId(), newId()];
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                          body_masked, button_payload)
    values (${pressed}, 1, ${ids.thread}, 'inbound', 'button', ${`wamid.privacy.${pressed}`},
            ${marker}, ${marker})`;
  // A message gets its summary only once what it carried is gone, never as it is written.
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id)
    values (${unkept}, 1, ${ids.thread}, 'inbound', 'media', ${`wamid.privacy.${unkept}`})`;
  await tx`update whatsapp_messages
              set media_summary = ${tx.json({ name: marker, contentType: 'video/mp4', verdict: 'not_kept' })}
            where id = ${unkept}`;
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                          template_params, status, sent_by)
    values (${told}, 1, ${ids.thread}, 'outbound', 'template', 'privacy_fixture',
            ${tx.json([marker])}, 'queued', ${o})`;
  add(rows, 'whatsapp_messages', ids.message, pressed, unkept, told);
  const disposition = await tx<{ id: string }[]>`
    select d.id from call_dispositions d
     where d.entity_id is null and d.segment is null and d.archived_at is null
     order by d.position limit 1`;
  await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                              disposition_id, attempt_no, started_at)
    values (${ids.call}, 1, ${ids.lead}, ${o}, 'outbound', 'manual', ${disposition[0]?.id ?? null}, 1, now())`;
  add(rows, 'calls', ids.call);
  const recording = await file(tx, rows, o, 'call_recording');
  const transcript = await file(tx, rows, o, 'call_transcript');
  await tx`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id, direction,
                                       series, purpose, provider_call_sid, status, started_at, ended_at,
                                       duration_s, recording_file_id, transcript_file_id, call_id)
    values (${ids.providerCall}, 1, ${ids.lead}, ${ids.phone}, ${o}, 'outbound', '140', 'promotional',
            ${`privacy-${ids.providerCall}`}, 'completed', now(), now(), 30, ${recording}, ${transcript},
            ${ids.call})`;
  add(rows, 'provider_calls', ids.providerCall);
  const copilot = newId();
  await tx`insert into copilot_notes (id, entity_id, opportunity_id, provider_call_id, kind, body, created_by)
    values (${copilot}, 1, ${ids.lead}, ${ids.providerCall}, 'call_summary', ${marker}, ${COPILOT})`;
  add(rows, 'copilot_notes', copilot);

  // The quote, the order with a proforma (so the law keeps it), its milestone, loan and budget.
  const quotePdf = await file(tx, rows, o, 'quote_pdf');
  const signedQuote = await file(tx, rows, o, 'signed_quote');
  await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                               price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                               subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by,
                               pdf_file_id, signed_file_id, state, accepted_via)
    values (${ids.quote}, 1, ${no('Q')}, '2098-99', ${ids.lead}, ${ids.account}, ${ids.site},
            ${tierId('dealer')}, ${s.priceList}, 'none', '08', 'intra', now() + interval '15 days',
            0, 0, 0, 0, 0, 0, 0, ${o}, ${quotePdf}, ${signedQuote}, 'accepted', 'signed_upload')`;
  add(rows, 'quotes', ids.quote);
  const version = newId();
  await tx`insert into quote_versions (id, entity_id, quote_id, version, snapshot_json, created_by)
    values (${version}, 1, ${ids.quote}, 1, ${tx.json({ customer: marker })}, ${o})`;
  add(rows, 'quote_versions', version);
  await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, site_id,
                                     tier_id, price_list_id, place_of_supply_state, supply_kind, subtotal,
                                     cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
    values (${ids.order}, 1, ${no('SO')}, '2098-99', ${ids.quote}, ${ids.lead}, ${ids.account}, ${ids.site},
            ${tierId('dealer')}, ${s.priceList}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0, ${o})`;
  add(rows, 'sales_orders', ids.order);
  const proformaPdf = await file(tx, rows, o, 'proforma_pdf');
  const proforma = newId();
  await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
                                  supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                                  grand_total, created_by, pdf_file_id)
    values (${proforma}, 1, ${no('PI')}, '2098-99', ${ids.order}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0,
            ${o}, ${proformaPdf})`;
  add(rows, 'proformas', proforma);
  await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                           paid_amount, due_rule, state, created_by)
    values (${ids.milestone}, 1, ${ids.order}, 1, 'advance', 'Advance', 100, 1, 'on_confirmation',
            'part_paid', ${o})`;
  add(rows, 'payment_milestones', ids.milestone);
  const loan = newId();
  await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_id, amount,
                                       created_by)
    values (${loan}, 1, ${ids.account}, ${ids.order}, ${s.lender}, 1.00, ${o})`;
  add(rows, 'customer_loans', loan);
  await tx`insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items)
    values (${ids.order}, 1, 1.00, 0)`;
  add(rows, 'job_budgets', ids.order);

  // Tally: the sales voucher, its link to the order, the payment it made, the customer's ledger.
  await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                                       type_name, voucher_no, voucher_date, party_name, party_gstin,
                                       amount, is_cancelled, is_optional, payload_json, state,
                                       state_changed_at, received_at, updated_at)
    values (${ids.voucher}, 1, ${`privacy ${s.tag}`}, ${s.connector}, ${`pv-${ids.voucher}`}, 5, 'sales',
            'Sales', ${`PV/${String(n)}`}, '2098-04-01', ${marker}, ${gstin}, 100.00, false, false,
            '{}'::jsonb, 'received', now(), now(), now())`;
  add(rows, 'tally_vouchers', ids.voucher);
  await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                                             sales_order_id, ref_type, ref_id, method, applied, created_by)
    values (${ids.link}, 1, ${ids.voucher}, 5, ${ids.order}, 'sales_order', ${ids.order}, 'manual', 1.00, ${o})`;
  add(rows, 'reconciliation_links', ids.link);
  const payment = newId();
  await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id,
                                 tally_voucher_id, reconciliation_link_id, source, amount, paid_on,
                                 created_by)
    values (${payment}, 1, ${ids.account}, ${ids.order}, ${ids.milestone}, ${ids.voucher}, ${ids.link},
            'tally_receipt', 1.00, '2098-04-02', ${o})`;
  add(rows, 'payments', payment);
  const settled = newId();
  await tx`insert into order_money_settlements (id, entity_id, sales_order_id, amount, note, created_by)
    values (${settled}, 1, ${ids.order}, 1.00, ${marker}, ${o})`;
  add(rows, 'order_money_settlements', settled);
  const ledger = newId();
  await tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id, name,
                                      parent, gstin, opening_balance, closing_balance, as_of, received_at,
                                      updated_at)
    values (${ledger}, 1, ${`privacy ${s.tag}`}, ${s.connector}, ${`pv-${ledger}`}, 7, ${marker},
            'Sundry Debtors', ${gstin}, 0.00, 100.00, '2098-04-01', now(), now())`;
  add(rows, 'tally_ledgers', ledger);

  // The project, its step, survey, photo, signature, inspection, costs and visit.
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                 scheme, flow, template_version_id, owner_id, created_by)
    values (${ids.project}, 1, ${no('PRJ')}, '2098-99', ${ids.order}, ${ids.account}, ${ids.site},
            'commercial_epc', 'none', 'standard', ${s.template}, ${o}, ${o})`;
  add(rows, 'projects', ids.project);
  await tx`insert into project_milestones (id, entity_id, project_id, position, key, title)
    values (${ids.step}, 1, ${ids.project}, 1, 'survey', 'privacy step')`;
  await tx`insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
    values (${ids.survey}, 1, ${ids.project}, 'rooftop', ${s.engineer}, ${tx.json({ note: marker })},
            ${s.engineer})`;
  add(rows, 'surveys', ids.survey);
  const photoFile = await file(tx, rows, o, 'survey_photo', { captured: true });
  const photo = newId();
  await tx`insert into survey_photos (id, entity_id, survey_id, project_id, file_id, requirement_code, added_by)
    values (${photo}, 1, ${ids.survey}, ${ids.project}, ${photoFile}, 'site_photos', ${o})`;
  add(rows, 'survey_photos', photo);
  const signatureFile = await file(tx, rows, o, 'signature');
  const signature = newId();
  await tx`insert into project_signatures (id, entity_id, project_id, milestone_id, file_id, signer_name,
                                           recorded_by)
    values (${signature}, 1, ${ids.project}, ${ids.step}, ${signatureFile}, ${marker}, ${o})`;
  add(rows, 'project_signatures', signature);
  // J11: the project's handover with its kit, and its maintenance contract term.
  const kitFile = await file(tx, rows, o, 'handover_kit_pdf');
  const handover = newId();
  await tx`insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                                          warranty_basis, serials_registered, kit_requested_at,
                                          kit_file_id, kit_ready_at)
    values (${handover}, 1, ${ids.project}, '2098-05-02T05:00:00Z', ${o}, 'handover', 0,
            '2098-05-02T05:00:00Z', ${kitFile}, '2098-05-02T05:10:00Z')`;
  add(rows, 'project_handovers', handover);
  const cmc = newId();
  await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, created_by)
    values (${cmc}, 1, ${ids.project}, '2098-05-02', '2103-05-01', 5, ${o})`;
  add(rows, 'cmc_register', cmc);
  const qcPhoto = await file(tx, rows, o, 'qc_photo');
  const inspection = newId();
  await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                                       photo_file_ids, submitted_at, submitted_by)
    values (${inspection}, 1, ${ids.project}, ${ids.step}, ${s.checklist},
            '[{"key": "earthing", "value": true}]'::jsonb, ${[qcPhoto]}::uuid[], now(), ${s.engineer})`;
  add(rows, 'qc_inspections', inspection);
  const costLine = newId();
  await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount, created_by)
    values (${costLine}, 1, ${ids.project}, 'labour', 1, 100.00, 100.00, ${o})`;
  add(rows, 'project_cost_lines', costLine);
  // The cost line posts its job cost entry itself.
  const costEntries = await tx<{ id: string }[]>`
    select id from job_cost_entries where ref_id = ${costLine}`;
  add(rows, 'job_cost_entries', ...costEntries.map((c) => c.id));
  await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                       ends_at, proposed_by, created_by)
    values (${ids.slot}, 1, ${ids.project}, ${ids.step}, ${s.engineer}, '2098-06-01T04:00:00Z',
            '2098-06-01T06:00:00Z', ${o}, ${o})`;
  add(rows, 'schedule_slots', ids.slot);
  const offer = newId();
  await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id, position,
                                     engineer_id, starts_at, ends_at, expires_at, created_by)
    values (${offer}, 1, ${ids.thread}, ${ids.project}, ${ids.step}, ${offer}, 1, ${s.engineer},
            '2098-06-04T04:00:00Z', '2098-06-04T06:00:00Z', '2098-06-05T00:00:00Z', ${o})`;
  add(rows, 'visit_offers', offer);

  // The papers: one asked for, one filed (an Aadhaar card and a PAN, by their last four, and a
  // bank detail), one sent and never filed, and one of company 2 for the same customer.
  await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                                          requested_on, requested_by, send_outcome, thread_id, message_id,
                                          sent_at)
    values (${ids.request}, 1, ${ids.project}, ${ids.account}, 'survey', array['electricity_bill'],
            '2098-01-01', ${o}, 'queued', ${ids.thread}, ${ids.message}, now())`;
  add(rows, 'document_requests', ids.request);
  const paperFile = await file(tx, rows, o, 'customer_document', { accountId: ids.account });
  await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                                  sensitive, filed_by_kind, filed_by)
    values (${ids.document}, 1, ${ids.account}, ${ids.project}, 'identity_proof', 'identity_proof',
            ${paperFile}, true, 'person', ${o})`;
  add(rows, 'documents', ids.document);
  const identity = newId();
  await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                           masked_file_id, created_by)
    values (${identity}, 1, ${ids.account}, ${ids.document}, 'aadhaar', '4321', ${paperFile}, ${o})`;
  add(rows, 'identity_documents', identity);
  // The same paper's PAN, which the copy lists by its last four, and a bank detail it never lists.
  const pan = newId();
  const bank = newId();
  await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                           masked_file_id, created_by)
    values (${pan}, 1, ${ids.account}, ${ids.document}, 'pan', '5678', ${paperFile}, ${o}),
           (${bank}, 1, ${ids.account}, ${ids.document}, 'bank_proof', '9012', ${paperFile}, ${o})`;
  add(rows, 'identity_documents', pan);
  add(rows, 'identity_documents', bank);
  const sent = await file(tx, rows, o, 'whatsapp_media', { track: false });
  const sentMessage = newId();
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                          file_id)
    values (${sentMessage}, 1, ${ids.thread}, 'inbound', 'media', ${`wamid.privacy.${sentMessage}`},
            ${sent})`;
  const intakeCopy = await file(tx, rows, o, 'customer_document', {
    accountId: ids.account,
    track: false,
  });
  const intake = newId();
  await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                         message_id, source_file_id, state, sender_is_customer,
                                         scan_clean, masked_file_id, suggested_kind, confidence,
                                         classified_at, review_reason, created_by)
    values (${intake}, 1, ${ids.request}, ${ids.project}, ${ids.account}, ${ids.thread}, ${sentMessage},
            ${sent}, 'masked', true, true, ${intakeCopy}, 'electricity_bill', 0.5, now(), 'trial', ${o})`;
  add(rows, 'document_intakes', intake);
  const otherPaperFile = await file(tx, rows, o, 'customer_document', {
    entityId: 2,
    accountId: ids.account,
    track: false,
  });
  const otherCompanyDocument = newId();
  await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive,
                                  filed_by_kind, filed_by)
    values (${otherCompanyDocument}, 2, ${ids.account}, 'electricity_bill', 'electricity_bill',
            ${otherPaperFile}, false, 'person', ${o})`;

  // The subsidy: the application, a gate, its history and the DISCOM pack.
  await tx`insert into subsidy_applications (id, entity_id, project_id, state, consumer_no,
                                             portal_application_no, discom, created_by)
    values (${ids.application}, 1, ${ids.project}, 'survey', ${`CN${String(n)}0042`},
            ${`PA${String(n)}0042`}, 'JVVNL', ${o})`;
  add(rows, 'subsidy_applications', ids.application);
  await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                                      submitted_at, submitted_by)
    values (${ids.gate}, 1, ${ids.application}, ${ids.project}, 'portal_registration', 1, 'submitted', now(), ${o})`;
  add(rows, 'subsidy_gates', ids.gate);
  const gateEvent = newId();
  await tx`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state, to_state,
                                            actor_id)
    values (${gateEvent}, 1, ${ids.gate}, ${ids.project}, 'submit', 'pending', 'submitted', ${o})`;
  add(rows, 'subsidy_gate_events', gateEvent);
  const packFile = await file(tx, rows, o, 'discom_pack_pdf');
  const pack = newId();
  await tx`insert into discom_packs (id, entity_id, project_id, gate_id, gate, reason, state, file_id,
                                     requested_by, ready_at)
    values (${pack}, 1, ${ids.project}, ${ids.gate}, 'portal_registration', 'submitted', 'ready',
            ${packFile}, ${o}, now())`;
  add(rows, 'discom_packs', pack);

  // The dispatch of the order, its challan and e-way bill; a reminder; the product delivered.
  const arrival = await file(tx, rows, o, 'arrival_photo');
  await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                   state, driver_name, driver_phone, arrival_photo_file_id,
                                   consignment_value, departed_at, delivered_at, created_by)
    values (${ids.dispatch}, 1, ${n}, 'delivery', ${ids.order}, ${s.hub}, 'delivered', 'privacy driver',
            ${`+91${testPhone()}`}, ${arrival}, 100.00, '2098-05-01T04:00:00Z', '2098-05-01T09:00:00Z', ${o})`;
  add(rows, 'dispatches', ids.dispatch);
  // One piece of it came back and was credited, never invoiced, in Accounts' words.
  const goodsBack = newId();
  await tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, state,
                                      reason, created_by)
    values (${goodsBack}, 1, ${n}, 'customer', ${ids.dispatch}, ${s.hub}, 'draft', 'privacy return', ${o})`;
  const credited = newId();
  await tx`insert into order_goods_credited (id, entity_id, sales_order_id, return_id, amount, note,
                                             never_invoiced_at, never_invoiced_by, created_by)
    values (${credited}, 1, ${ids.order}, ${goodsBack}, 1.00, ${marker}, now(), ${o}, ${o})`;
  add(rows, 'order_goods_credited', credited);
  const challanPdf = await file(tx, rows, o, 'challan_pdf');
  // The labels of its packages, which name the customer and the place.
  await file(tx, rows, o, 'package_label_sheet');
  const challan = newId();
  await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, pdf_file_id,
                                          created_by)
    values (${challan}, 1, ${ids.dispatch}, ${no('DC')}, '2098-99', ${n}, ${challanPdf}, ${o})`;
  add(rows, 'delivery_challans', challan);
  const eway = newId();
  await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                                   linked_ref_type, linked_ref, recorded_by)
    values (${eway}, 1, ${ids.dispatch}, ${`28${String(n).padStart(10, '0')}`}, now(),
            now() + interval '1 day', 'RJ14AB1234', 'challan', 'privacy challan', ${o})`;
  add(rows, 'eway_bills', eway);
  const reminder = newId();
  await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id,
                                          days_after_due, reminded_on, amount_due, with_upi, thread_id,
                                          message_id, created_by)
    values (${reminder}, 1, ${ids.milestone}, ${ids.order}, ${ids.account}, 0, '2098-04-01', 99.00, false,
            ${ids.thread}, ${ids.message}, ${o})`;
  add(rows, 'payment_reminders', reminder);
  await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, account_id, site_id,
                                created_by)
    values (${ids.serial}, 1, ${s.item}, ${`PV-${s.tag}-${String(n)}`}, 'in_stock', ${s.bin},
            ${ids.account}, ${ids.site}, ${o})`;
  add(rows, 'serials', ids.serial);
  await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id,
                                        reported_fault, state, created_by)
    values (${ids.claim}, 1, ${no('WC')}, ${ids.account}, ${ids.site}, ${s.item}, ${ids.serial},
            'No water flow', 'serial_identified', ${o})`;
  add(rows, 'warranty_claims', ids.claim);

  // A referral partner's terms and commission, and a dealer's credit.
  if (options.partner !== false) {
    await tx`insert into referral_partners (account_id, code, created_by)
      values (${ids.account}, ${`P${String(n)}${s.tag.slice(0, 4)}`.toUpperCase()}, ${o})`;
    add(rows, 'referral_partners', ids.account);
    await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by)
      values (${ids.commissionRule}, ${ids.account}, 'fixed', 1.00, '2098-04-01', ${o})`;
    add(rows, 'commission_rules', ids.commissionRule);
    await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
                                              commission_rule_id, basis, rate, measure, amount, created_by)
      values (${ids.commission}, 1, ${ids.account}, ${ids.lead}, ${ids.order}, ${ids.commissionRule}, 'fixed',
              1.00, 1, 1.00, ${o})`;
    add(rows, 'commission_accruals', ids.commission);
    const partnerIncentive = newId();
    await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, partner_id,
                                             commission_accrual_id, month, sales_order_id, amount, created_by)
      values (${partnerIncentive}, 1, 0, 'accrue', 'accrued', 'earned', ${ids.account}, ${ids.commission},
              '2098-04-01', ${ids.order}, 1.00, ${o})`;
    add(rows, 'incentive_accruals', partnerIncentive);
  }
  const terms = newId();
  await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
    values (${terms}, 1, ${ids.account}, 1.00, 1, ${o})`;
  add(rows, 'dealer_terms', terms);
  const outstanding = newId();
  await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
    values (${outstanding}, 1, ${ids.account}, 0, '2098-04-01', ${o})`;
  add(rows, 'dealer_outstanding', outstanding);

  // The import row that made the lead, a notice, a spoken request, the audit row, the platform's
  // payloads and an earlier case about the person.
  const importFile = await file(tx, rows, o, 'import', { track: false });
  await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
    values (${ids.job}, 1, 'leads', ${importFile}, 'csv', '[]'::jsonb, ${o})`;
  await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, normalised_json, dedupe_json,
                                    state, created_type, created_id, created_by)
    values (${ids.job}, 1, 1, ${tx.json({ name: marker })}, ${tx.json({ name: marker })}, '{}'::jsonb,
            'committed', 'opportunity', ${ids.lead}, ${o})`;
  add(rows, 'import_rows', `${ids.job}/1`);
  const notice = newId();
  await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json,
                                      dedupe_key)
    values (${notice}, ${o}, 1, 'lead_assigned', 'opportunity', ${ids.lead},
            ${tx.json({ opportunityId: ids.lead })}, ${`privacy:${notice}`})`;
  add(rows, 'notifications', notice);
  const session = newId();
  await tx`insert into principals (id, kind, display_name, created_by)
    values (${session}, 'voice_session', 'privacy voice', ${o})`;
  await tx`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording, max_minutes)
    values (${session}, ${o}, 1, ${[1]}::smallint[], 'ask', false, 15)`;
  const command = newId();
  await tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type, input_json,
                                       expires_at)
    values (${command}, 1, ${session}, ${o}, ${command}, 'crm.task.create',
            ${tx.json({ entityId: '1', opportunityId: ids.lead, title: marker })}, now() + interval '1 minute')`;
  add(rows, 'voice_commands', command);
  const audit = newId();
  await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command, aggregate_type,
                                   aggregate_id, outcome, input_json)
    values (${audit}, 1, ${o}, 'user', 'test.privacy_fixture', 'opportunity', ${ids.lead}, 'ok',
            ${tx.json({ accountId: ids.account, name: marker })})`;
  add(rows, 'audit_logs', audit);
  const webhook = newId();
  await tx`insert into webhook_inbox (id, provider, provider_event_id, payload_json, payload_sha256, entity_id,
                                   signature_ok)
    values (${webhook}, 'meta_whatsapp', ${`privacy-${webhook}`}, ${tx.json({ from: e164, text: marker })},
            ${'0'.repeat(64)}, 1, true)`;
  add(rows, 'webhook_inbox', webhook);
  const event = newId();
  await tx`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id, payload_json,
                                      published_at)
    values (${event}, 1, 'crm.lead.created', 'opportunity', ${ids.lead}, ${tx.json({ v: 1, name: marker })}, now())`;
  add(rows, 'outbox_events', event);
  const key = `privacy-${newId().slice(-12)}`;
  await tx`insert into idempotency_keys (principal_id, key, command, input_hash, response_json, expires_at)
    values (${o}, ${key}, 'crm.lead.create', ${'0'.repeat(64)}, ${tx.json({ name: marker })},
            now() + interval '1 day')`;
  add(rows, 'idempotency_keys', `${o}/${key}`);
  const earlier = newId();
  await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details, received_on,
                                         due_on, state, handled_by, answer, closed_at, created_by)
    values (${earlier}, 1, 'access', 'contact', ${ids.contact}, 'Asked by letter', '2098-01-01', '2098-01-31',
            'answered', ${o}, 'Sent by post', now(), ${o})`;
  add(rows, 'privacy_requests', earlier);

  const result = {
    accountId: ids.account,
    contactId: ids.contact,
    phoneId: ids.phone,
    leadId: ids.lead,
    orderId: ids.order,
    projectId: ids.project,
    threadId: ids.thread,
    marker,
    rows,
    intakeCopyFileId: intakeCopy,
    otherCompanyDocumentId: otherCompanyDocument,
  };
  if (options.secondPerson !== true) return result;

  // A second person of the same customer, with their own phone, chat, paper sent and visit times.
  const second = {
    contactId: newId(),
    phoneId: newId(),
    threadId: newId(),
    rows: {} as Record<string, string[]>,
  };
  const secondMarker = `${marker} second`;
  await tx`insert into contacts (id, name, created_by) values (${second.contactId}, ${secondMarker}, ${o})`;
  add(second.rows, 'contacts', second.contactId);
  await tx`insert into account_contacts (account_id, contact_id, role, created_by)
    values (${ids.account}, ${second.contactId}, 'family', ${o})`;
  const secondE164 = `+91${testPhone()}`;
  await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
    values (${second.phoneId}, ${second.contactId}, ${secondE164}, true, true, ${o})`;
  await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                         opportunity_id, created_by)
    values (${second.threadId}, 1, ${s.channel}, ${secondE164.slice(1)}, ${ids.account}, ${second.phoneId},
            ${ids.lead}, ${o})`;
  add(second.rows, 'whatsapp_threads', second.threadId);
  const secondSent = await file(tx, second.rows, o, 'whatsapp_media');
  const secondMessage = newId();
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                          body_masked, file_id)
    values (${secondMessage}, 1, ${second.threadId}, 'inbound', 'media',
            ${`wamid.privacy.${secondMessage}`}, ${secondMarker}, ${secondSent})`;
  const secondCopy = await file(tx, second.rows, o, 'customer_document', {
    accountId: ids.account,
  });
  const secondIntake = newId();
  await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                         message_id, source_file_id, state, sender_is_customer,
                                         scan_clean, masked_file_id, suggested_kind, confidence,
                                         classified_at, review_reason, created_by)
    values (${secondIntake}, 1, ${ids.request}, ${ids.project}, ${ids.account}, ${second.threadId},
            ${secondMessage}, ${secondSent}, 'masked', true, true, ${secondCopy}, 'property_papers', 0.5,
            now(), 'trial', ${o})`;
  add(second.rows, 'document_intakes', secondIntake);
  const secondOffer = newId();
  await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id, position,
                                     engineer_id, starts_at, ends_at, expires_at, created_by)
    values (${secondOffer}, 1, ${second.threadId}, ${ids.project}, ${ids.step}, ${secondOffer}, 1,
            ${s.engineer}, '2098-06-07T04:00:00Z', '2098-06-07T06:00:00Z', '2098-06-08T00:00:00Z', ${o})`;
  add(second.rows, 'visit_offers', secondOffer);
  return {
    ...result,
    second: { contactId: second.contactId, threadId: second.threadId, rows: second.rows },
  };
}

/**
 * Someone on the staff of company 1 with a user, and a row in every staff-side table: their
 * sign-in, devices and settings, attendance, corrections and reviews, time away, expense claims
 * with a receipt, incentives, notices, work schedule, crew, Ask Shakti and spoken requests, and an
 * earlier case about them.
 */
/** Someone on the staff, whose assignment and visit are on `projectId` (the customer's). */
async function employee(
  tx: Tx,
  s: Shared,
  label: string,
  projectId: string,
): Promise<PrivacyEmployee> {
  const rows: Record<string, string[]> = {};
  const o = s.owner;
  const marker = `Privacy staff ${label} ${s.tag}`;
  // A month of its own for the company's reimbursement run, which is one a month.
  const number = s.number * 2 + (label === 'control' ? 1 : 0);
  const userId = await user(tx, marker, [1]);
  add(rows, 'principals', userId);
  add(rows, 'users', userId);
  const [role] = await tx<
    { id: string }[]
  >`select id from user_entity_roles where user_id = ${userId}`;
  add(rows, 'user_entity_roles', role?.id ?? '');
  const employeeId = newId();
  const shift = newId();
  await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                               weekly_off_days, created_by)
    values (${shift}, 1, ${`privacy shift ${s.tag} ${label}`}, '09:30', '18:00', 30, 10, '{7}', ${o})`;
  await tx`insert into employees (id, entity_id, user_id, name, phone, shift_id, office, joined_on, created_by)
    values (${employeeId}, 1, ${userId}, ${marker}, ${`+91${testPhone()}`}, ${shift}, 'Jaipur',
            '2090-01-01', ${o})`;
  add(rows, 'employees', employeeId);

  // Sign-in and settings.
  const authAccount = newId();
  await tx`insert into auth_accounts (id, user_id, account_id, provider_id, password)
    values (${authAccount}, ${userId}, ${userId}, 'credential', 'privacy-fixture-hash')`;
  add(rows, 'auth_accounts', authAccount);
  const verification = newId();
  await tx`insert into auth_verifications (id, identifier, value, expires_at)
    values (${verification}, ${`privacy-${userId}`}, 'privacy fixture value', now() + interval '1 hour')`;
  add(rows, 'auth_verifications', verification);
  const sessionRow = newId();
  await tx`insert into sessions (id, user_id, token, expires_at, ip_address, user_agent)
    values (${sessionRow}, ${userId}, ${`privacy-${sessionRow}`}, now() + interval '1 day', '127.0.0.1', 'fixture')`;
  add(rows, 'sessions', sessionRow);
  const twoFactor = newId();
  await tx`insert into user_two_factor (id, user_id, secret, backup_codes)
    values (${twoFactor}, ${userId}, 'privacy fixture secret', 'privacy fixture codes')`;
  add(rows, 'user_two_factor', twoFactor);
  const device = newId();
  await tx`insert into mobile_devices (id, user_id, device_id, name, app_version, refresh_token_hash,
                                       refresh_family_id, refresh_expires_at, signed_in_at)
    values (${device}, ${userId}, ${newId()}, 'Galaxy M14', '1.0.0', ${hex64()}, ${newId()},
            now() + interval '30 days', now())`;
  add(rows, 'mobile_devices', device);
  const push = newId();
  await tx`insert into push_subscriptions (id, user_id, endpoint, p256dh, auth)
    values (${push}, ${userId}, ${`https://push.example.test/${push}`}, ${'k'.repeat(87)},
            ${'a'.repeat(22)})`;
  add(rows, 'push_subscriptions', push);
  const preference = newId();
  await tx`insert into notification_preferences (id, user_id, type) values (${preference}, ${userId}, 'lead_assigned')`;
  add(rows, 'notification_preferences', preference);
  const view = newId();
  await tx`insert into saved_views (id, principal_id, screen, name, settings_json)
    values (${view}, ${userId}, 'leads', 'privacy view', '{}'::jsonb)`;
  add(rows, 'saved_views', view);
  const profile = newId();
  await tx`insert into caller_profiles (id, user_id, entity_id, is_converter, presence)
    values (${profile}, ${userId}, 1, false, 'present')`;
  add(rows, 'caller_profiles', profile);
  const team = newId();
  await tx`insert into teams (id, entity_id, name) values (${team}, 1, ${`privacy team ${s.tag} ${label}`})`;
  const target = newId();
  await tx`insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on, value, set_by)
    values (${target}, 1, 'caller', ${userId}, ${team}, 'calls', 'day', '2026-01-01', 10, ${o})`;
  add(rows, 'targets', target);
  // In no team, as their role says, so the trigger finds nothing to add as this commits.
  const stay = newId();
  await tx`insert into team_membership_changes (id, entity_id, user_id, team_id, from_at)
    values (${stay}, 1, ${userId}, null, '2026-01-01')`;
  add(rows, 'team_membership_changes', stay);
  const notice = newId();
  await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key)
    values (${notice}, ${userId}, 1, 'lead_assigned', 'opportunity', ${newId()}, ${`privacy:${notice}`})`;
  add(rows, 'notifications', notice);

  // Work: a crew they lead and belong to, a project assignment and a visit on the schedule.
  const crew = newId();
  await tx`insert into crews (id, entity_id, name, lead_id, created_by)
    values (${crew}, 1, ${`privacy crew ${s.tag} ${label}`}, ${userId}, ${o})`;
  add(rows, 'crews', crew);
  const member = newId();
  await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
    values (${member}, 1, ${crew}, ${userId}, ${o})`;
  add(rows, 'crew_members', member);
  const assignment = newId();
  await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
    values (${assignment}, 1, ${projectId}, ${userId}, ${o})`;
  add(rows, 'project_assignments', assignment);
  const [step] = await tx<{ id: string }[]>`
    select id from project_milestones where project_id = ${projectId} limit 1`;
  const slot = newId();
  await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                       ends_at, proposed_by, created_by)
    values (${slot}, 1, ${projectId}, ${step?.id ?? null}, ${userId}, '2098-07-01T04:00:00Z',
            '2098-07-01T06:00:00Z', ${o}, ${o})`;
  add(rows, 'schedule_slots', slot);
  const away = newId();
  await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
    values (${away}, 1, ${userId}, '2098-06-02T00:00:00Z', '2098-06-03T00:00:00Z', 'training', ${o})`;
  add(rows, 'unavailability', away);

  // Attendance, a correction asked for and a review.
  const site = newId();
  await tx`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m, created_by)
    values (${site}, 1, ${`privacy office ${s.tag} ${label}`}, 'office', 28.0229, 73.3119, 200, ${o})`;
  const selfie = await file(tx, rows, o, 'attendance_selfie', { track: false });
  const checkIn = newId();
  await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
                                          attendance_site_id, distance_m, within_geofence, needs_review,
                                          selfie_file_id, created_by)
    values (${checkIn}, 1, ${employeeId}, 'office_in', now(), 28.0329, 73.3119, 10, ${site}, 1112, false,
            true, ${selfie}, ${userId})`;
  add(rows, 'attendance_events', checkIn);
  const review = newId();
  await tx`insert into attendance_event_reviews (id, entity_id, event_id, decision, note, decided_by)
    values (${review}, 1, ${checkIn}, 'accepted', 'privacy reviewer note', ${o})`;
  add(rows, 'attendance_event_reviews', review);
  const fix = newId();
  await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, check_out_at, reason,
                                        state, requested_by)
    values (${fix}, 1, ${employeeId}, '2098-02-02', '2098-02-02 04:00:00+00', null, ${marker}, 'requested',
            ${userId})`;
  add(rows, 'regularisations', fix);

  // Leave, an expense claim reimbursed with a receipt, an incentive.
  const leaveType = newId();
  await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
    values (${leaveType}, 1, ${`privacy leave ${s.tag} ${label}`}, 12, false, true, ${o})`;
  const ask = newId();
  await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days,
                                       state, requested_by, note, decided_by, decided_at, withdrawn_by,
                                       withdrawn_at, withdraw_reason, approved_to_date)
    values (${ask}, 1, ${employeeId}, ${leaveType}, '2098-02-02', '2098-02-02', 1, 'cancelled', ${userId},
            ${marker}, ${o}, now(), ${o}, now(), 'privacy leave cancelled', '2098-02-03')`;
  add(rows, 'leave_requests', ask);
  const grant = newId();
  await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, reason, created_by)
    values (${grant}, 1, ${employeeId}, ${leaveType}, 'grant', 6, 'privacy grant', ${o})`;
  add(rows, 'leave_balances', grant);
  const run = newId();
  await tx`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
    select ${run}, 1, (make_date(${2100 + (number % 7000)}, ${1 + (Math.floor(number / 7000) % 12)}, 1)
                       + interval '1 month - 1 day')::date, 1, 1.00, ${o}`;
  add(rows, 'expense_reimbursements', run);
  const claim = newId();
  await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, created_by)
    values (${claim}, 1, ${employeeId}, 'draft', 1.00, null, ${userId})`;
  add(rows, 'expense_claims', claim);
  const receipt = await file(tx, rows, o, 'expense_receipt');
  const line = newId();
  await tx`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description,
                                      receipt_file_id, created_by)
    values (${line}, 1, ${claim}, 'fuel', '2098-02-02', 1.00, ${marker}, ${receipt}, ${userId})`;
  add(rows, 'expense_lines', line);
  const rule = newId();
  await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                                        release_on, published_by)
    select ${rule}, 1, 'tele_caller_lc', 'orders', coalesce(max(version), 0) + 1, '2090-01-01', 'flat',
           'order_paid', ${o}
      from incentive_rules where entity_id = 1 and role_key = 'tele_caller_lc' and metric = 'orders'`;
  const [order] = await tx<{ id: string }[]>`
    select sales_order_id as id from projects where template_version_id = ${s.template} order by id limit 1`;
  const incentive = newId();
  await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month,
                                           metric, target, actual, slab_pct, rate, measure, sales_order_id,
                                           amount, created_by)
    values (${incentive}, 1, 0, 'accrue', 'accrued', 'earned', ${userId}, ${rule}, '2098-04-01', 'orders',
            1, 1, 0, 1.00, 1, ${order?.id ?? null}, 1.00, ${o})`;
  add(rows, 'incentive_accruals', incentive);
  // HR4: the month's salary sheet for the CA, with their line, the run it took and its workbook.
  const workbook = await file(tx, rows, o, 'salary_sheet');
  const sheet = newId();
  await tx`insert into salary_sheets (id, entity_id, month_end, version, people_count, file_id, created_by)
    select ${sheet}, 1, month_end, 1, 1, ${workbook}, ${o} from expense_reimbursements where id = ${run}`;
  add(rows, 'salary_sheets', sheet);
  const sheetLine = newId();
  await tx`insert into salary_sheet_lines (id, entity_id, sheet_id, employee_id, name, office, has_shift,
                                           employed, incentive_amount, claim_count, reimbursed_amount)
    values (${sheetLine}, 1, ${sheet}, ${employeeId}, ${marker}, 'Jaipur', true, false, 1.00, 1, 1.00)`;
  add(rows, 'salary_sheet_lines', sheetLine);
  const sheetRun = newId();
  await tx`insert into salary_sheet_runs (id, entity_id, month_end, reimbursement_id, sheet_id)
    select ${sheetRun}, 1, month_end, ${run}, ${sheet} from expense_reimbursements where id = ${run}`;
  add(rows, 'salary_sheet_runs', sheetRun);
  // HP1: their words about a help page.
  const feedback = newId();
  await tx`insert into help_feedback (id, entity_id, author_id, screen, body)
    values (${feedback}, 1, ${userId}, 'leads', ${marker})`;
  add(rows, 'help_feedback', feedback);

  // Ask Shakti, a spoken request, and an earlier case about them.
  const conversation = newId();
  await tx`insert into ask_conversations (id, user_id, entity_id, entity_ids, title)
    values (${conversation}, ${userId}, 1, ${[1]}::smallint[], ${marker})`;
  add(rows, 'ask_conversations', conversation);
  const askMessage = newId();
  await tx`insert into ask_messages (id, conversation_id, user_id, entity_id, entity_ids, question, answer, outcome)
    values (${askMessage}, ${conversation}, ${userId}, 1, ${[1]}::smallint[], ${marker}, 'privacy answer', 'answered')`;
  add(rows, 'ask_messages', askMessage);
  const voice = newId();
  await tx`insert into principals (id, kind, display_name, created_by)
    values (${voice}, 'voice_session', 'privacy voice', ${userId})`;
  await tx`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording, max_minutes)
    values (${voice}, ${userId}, 1, ${[1]}::smallint[], 'ask', false, 15)`;
  add(rows, 'voice_sessions', voice);
  const command = newId();
  await tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type, input_json,
                                       expires_at)
    values (${command}, 1, ${voice}, ${userId}, ${command}, 'crm.task.create', ${tx.json({ entityId: '1', opportunityId: newId(), title: marker })},
            now() + interval '1 minute')`;
  add(rows, 'voice_commands', command);
  const earlier = newId();
  await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, employee_id, details, received_on,
                                         due_on, state, handled_by, answer, closed_at, created_by)
    values (${earlier}, 1, 'access', 'employee', ${employeeId}, 'Asked by letter', '2098-01-01', '2098-01-31',
            'answered', ${o}, 'Given by hand', now(), ${o})`;
  add(rows, 'privacy_requests', earlier);
  return { employeeId, userId, marker, rows };
}

function merge(
  subject: Record<string, string[]>,
  control: Record<string, string[]>,
): Record<string, PrivacyFixtureRows> {
  const out: Record<string, PrivacyFixtureRows> = {};
  for (const table of new Set([...Object.keys(subject), ...Object.keys(control)])) {
    out[table] = {
      key: table.startsWith('files:') ? 'x.id::text' : privacyRowKey(table),
      subject: subject[table] ?? [],
      control: control[table] ?? [],
    };
  }
  return out;
}

/** The coverage fixture: the customer and employee whose cases the coverage test runs, and controls. */
export async function seedPrivacySubjects(): Promise<PrivacySubjectsFixture> {
  return asMigrator((m) =>
    m.begin(async (tx) => {
      const s = await shared(tx);
      const subject = await customer(tx, s, 'subject');
      const control = await customer(tx, s, 'control');
      const staff = await employee(tx, s, 'subject', subject.projectId);
      const controlStaff = await employee(tx, s, 'control', subject.projectId);
      return {
        owner: s.owner,
        customer: subject,
        controlCustomer: control,
        employee: staff,
        controlEmployee: controlStaff,
        customerRows: merge(subject.rows, control.rows),
        staffRows: merge(staff.rows, controlStaff.rows),
      };
    }),
  );
}

let pairsShared: Shared | undefined;

/**
 * Two customers with a row in every customer-side table, neither a referral partner, for a merge of
 * one into the other (`customer-merge-coverage.test.ts`): a table that gets its row above is in the
 * pair without another line. The pairs of one test file share the hub, item and people behind them:
 * each item made is one more in every later suite's catalogue.
 */
export async function seedCustomerPair(): Promise<{
  owner: string;
  kept: PrivacyCustomer;
  merged: PrivacyCustomer;
}> {
  const made = await asMigrator((m) =>
    m.begin(async (tx) => {
      const base = pairsShared ?? (await shared(tx));
      // Each pair keeps its own names and numbers.
      const s = { ...base, tag: testTag(8), number: testNumber() };
      return {
        shared: base,
        owner: s.owner,
        kept: await customer(tx, s, 'subject', { partner: false }),
        merged: await customer(tx, s, 'control', { partner: false }),
      };
    }),
  );
  pairsShared = made.shared;
  return made;
}

/** A customer with two people, for the case of one person of a customer with others. */
export async function seedPrivacySharedCustomer(): Promise<{
  owner: string;
  customer: PrivacyCustomer;
  second: { contactId: string; threadId: string; rows: Record<string, string[]> };
}> {
  return asMigrator((m) =>
    m.begin(async (tx) => {
      const s = await shared(tx);
      const made = await customer(tx, s, 'shared', { secondPerson: true });
      if (!made.second) throw new Error('the second person was not made');
      return { owner: s.owner, customer: made, second: made.second };
    }),
  );
}
