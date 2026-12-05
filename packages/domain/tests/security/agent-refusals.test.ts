import {
  AGENT_FORBIDDEN_PERMISSIONS,
  FILE_PURPOSES,
  hasGrant,
  newId,
  PLATFORM_ONLY_PERMISSIONS,
  SYSTEM_ROLE_KEYS,
  type AgentRoleKey,
  type PermissionGrant,
  type PermissionKey,
  type SystemRoleKey,
} from '@shakti/contracts';
import {
  AGENT_MATRIX,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestVoicePrincipal,
  principalFor,
  SYSTEM_MATRIX,
} from '@shakti/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { AGENT_ACTION_TYPES, personOnly } from '../../src/ai/action-types';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { failureOf, runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

afterAll(closeDb);

/**
 * SECURITY §11 item 3: no agent principal, and not the system principal the event workers act as
 * (`system:workers`), may call a command that needs an admin, cost, audit, integrations, tax-rate,
 * price, catalogue or CRM set-up permission (SECURITY §3.3: agents make no price edits). The
 * commands are read from the registry, so a new one that needs such a permission is covered the
 * day it is registered.
 */
const PRICE_AND_CATALOGUE_EDITS: readonly PermissionKey[] = ['pricing.write', 'catalogue.write'];

function isRestricted(key: PermissionKey): boolean {
  return (
    (AGENT_FORBIDDEN_PERMISSIONS as readonly PermissionKey[]).includes(key) ||
    key.startsWith('admin.') ||
    key.startsWith('audit.') ||
    key.startsWith('integrations.') ||
    key === 'tax.rates.write' ||
    PRICE_AND_CATALOGUE_EDITS.includes(key)
  );
}

function needs(command: AnyCommand): PermissionKey[] {
  const own =
    typeof command.permission === 'string' ? [command.permission] : command.permission.keys;
  return [
    ...own,
    ...(command.alsoRequires ?? []).map((a) => a.permission),
    ...(command.alsoRequiresByInput?.keys ?? []),
  ];
}

const RESTRICTED: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => needs(command).some(isRestricted))
  .sort((a, b) => a.name.localeCompare(b.name));

const AGENTS = Object.keys(AGENT_MATRIX) as AgentRoleKey[];

/** Every service principal the sweep covers: the agents and the system principal. */
const SERVICES: (AgentRoleKey | SystemRoleKey)[] = [...AGENTS, ...SYSTEM_ROLE_KEYS];

function grantsOf(role: AgentRoleKey | SystemRoleKey): readonly PermissionGrant[] {
  return role.startsWith('system:')
    ? SYSTEM_MATRIX[role as SystemRoleKey]
    : AGENT_MATRIX[role as AgentRoleKey];
}

/**
 * A valid input for each restricted command, so the refusal comes from the guard and not from
 * validation. A command added to the registry with a restricted permission fails the first test
 * below until it has an input here.
 */
/** U1's supplier quote commands, restricted and for people only alike. */
const U1_QUOTE_INPUTS: Record<string, unknown> = {
  'procurement.quote.record': {
    vendorId: newId(),
    itemId: newId(),
    entityId: 1,
    rate: '41.5',
    validFrom: '2031-04-01',
    validUntil: '2031-05-01',
  },
  'procurement.quote.withdraw': { quoteId: newId() },
};

/** TC2: Admin › Integrations › Tally, an Executive's alone (admin.integrations.write). */
const TC2_CONNECTOR_INPUTS: Record<string, unknown> = {
  'tally.connector.register': { name: 'Refused connector', key: 'k'.repeat(43) },
  'tally.connector.map': { connectorId: newId(), tallyCompany: 'Refused company', entityId: 1 },
  'tally.connector.unmap': { connectorId: newId(), entityId: 1, tallyCompany: 'Tally company' },
  'tally.connector.rotate': { connectorId: newId(), key: 'k'.repeat(43) },
  'tally.connector.retire_key': { connectorId: newId() },
  'tally.connector.revoke': { connectorId: newId() },
};

/**
 * U2's approval of a purchase order and its Download PDF: restricted (procurement.rate.read) and
 * for people only.
 */
const U2_APPROVE_INPUTS: Record<string, unknown> = {
  'procurement.po.approve': { purchaseOrderId: newId() },
  'procurement.po.pdf.request': { purchaseOrderId: newId() },
};

/** FN4: the monthly stock valuation check, people's only and behind finance.cost.read. */
const FN4_INPUTS: Record<string, unknown> = {
  'finance.stock_valuation.record': { entityId: 1, month: '2026-01', tallyValue: '1000.00' },
  'finance.stock_valuation.revise': {
    entityId: 1,
    month: '2026-01',
    version: 1,
    tallyValue: '1000.00',
    reason: 'Tally figure retyped',
  },
};

/** FN5: every step of an expense claim's approval, and the month's reimbursement and its file. */
const FN5_INPUTS: Record<string, unknown> = {
  'finance.expense.claim.manager_approve': { id: newId(), entityId: 1 },
  'finance.expense.claim.accounts_approve': { id: newId(), entityId: 1 },
  'finance.expense.claim.reject': { id: newId(), entityId: 1, reason: 'Refused claim' },
  'finance.expense.reimburse': { entityId: 1, month: '2026-01' },
  'finance.expense.reimbursement.export': { id: newId(), entityId: 1 },
};

/** J2: a company's lenders (admin.entities.write), and a customer's loans (crm.account.write). */
const J2_LENDER_INPUTS: Record<string, unknown> = {
  'crm.lender.create': { entityId: 1, name: 'Refused lender' },
  'crm.lender.update': { entityId: 1, lenderId: newId(), isActive: false },
};
const J2_LOAN_INPUTS: Record<string, unknown> = {
  'crm.loan.create': { entityId: 1, orderId: newId(), lenderId: newId(), amount: '1000.00' },
  'crm.loan.sanction': { entityId: 1, loanId: newId(), sanctionedAmount: '1000.00' },
  'crm.loan.disburse': { entityId: 1, loanId: newId() },
  'crm.loan.reject': { entityId: 1, loanId: newId(), reason: 'Refused' },
  'crm.loan.gates.waive': { entityId: 1, loanId: newId(), reason: 'Paid in cash' },
};

/** J6: a project's cost lines need finance.cost.read, which no agent holds. */
const J6_COST_INPUTS: Record<string, unknown> = {
  'projects.cost.add': {
    entityId: 1,
    projectId: newId(),
    kind: 'labour',
    quantity: '1',
    rate: '850.00',
  },
  'projects.cost.reverse': { entityId: 1, lineId: newId() },
};

const INPUTS: Record<string, unknown> = {
  // RP1a: the stock valuation's download names `finance.cost.read`.
  'reports.report.export': {
    report: 'stock_valuation',
    entityId: 1,
    filters: { asOf: '2031-01-31' },
  },
  ...TC2_CONNECTOR_INPUTS,
  ...U2_APPROVE_INPUTS,
  // A customer's price tier decides every price they are quoted (PRICE-1).
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null },
  // The human controls of the agents (SECURITY §3.3): no agent decides on its own suggestions,
  // changes its autonomy or stops agents.
  'agents.config.set': {
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    entityId: 1,
    autonomy: 'needs_approval',
  },
  'agents.inbox.approve': { entityId: 1, itemId: newId() },
  'agents.inbox.edit': { entityId: 1, itemId: newId(), changes: { title: 'Refused edit' } },
  'agents.inbox.reject': { entityId: 1, itemId: newId() },
  'agents.inbox.dismiss': { entityId: 1, itemId: newId() },
  'agents.inbox.complete': { entityId: 1, itemId: newId() },
  'agents.killswitch.set': { agent: null, entityId: 1, enabled: true },
  // AU1: the Executive's sign-off that lets an agent act on its own (phase6 §5).
  'agents.promotion.signoff': {
    entityId: 1,
    agent: 'agent:copilot',
    actionType: 'crm.lead.qualification.set',
  },
  'admin.role.permissions.set': {
    roleKey: 'tele_caller_cc',
    grants: [{ permission: 'crm.lead.read', scope: 'all' }],
    expectedVersion: '0'.repeat(64),
  },
  'admin.session.revoke': { sessionId: newId() },
  // F1: the feature flags.
  'admin.flag.set': { key: 'field.refusal_sweep', entityId: null, enabled: true },
  'admin.user.lock.clear': { userId: newId() },
  'admin.user.invite': {
    email: 'agent-refusal@shakti.test',
    displayName: 'Refused invite',
    entityRoles: [{ entityId: 1, roleKey: 'tele_caller_cc' }],
  },
  'admin.user.reactivate': { userId: newId() },
  'admin.user.role.set': {
    userId: newId(),
    entityRoles: [{ entityId: 1, roleKey: 'tele_caller_cc' }],
  },
  'admin.user.suspend': { userId: newId() },
  'admin.user.two_factor.reset': { userId: newId() },
  'crm.commission_rule.set': {
    partnerId: null,
    basis: 'fixed',
    amount: '500.00',
    effectiveFrom: '2031-04-01',
  },
  'crm.disposition.set': {
    entityId: 1,
    segment: null,
    dispositions: [{ key: 1, label: 'Interested', nextAction: 'callback' }],
  },
  'crm.pipeline.update': { pipelineId: newId(), lockHours: 24 },
  'crm.referral_partner.create': {
    entityId: 1,
    name: 'Refused partner',
    phone: '9800000000',
    code: 'AGENT124',
  },
  'crm.referral_partner.set': { accountId: newId(), code: 'AGENT123', isActive: true },
  'crm.score_rule.set': { entityId: 1, segment: null, rules: [] },
  'crm.stage.archive': { stageId: newId() },
  'crm.stage.create': { pipelineId: newId(), name: 'Refused stage' },
  'crm.stage.reorder': { pipelineId: newId(), stageIds: [newId()] },
  'crm.stage.update': { stageId: newId(), name: 'Refused stage' },
  'catalogue.item.archive': { itemId: newId() },
  'catalogue.item.create': {
    sku: 'REFUSED-1',
    name: 'Refused item',
    category: 'other',
    hsn: '8413',
    unit: 'nos',
    specs: {},
  },
  'catalogue.item.update': {
    itemId: newId(),
    sku: 'REFUSED-1',
    name: 'Refused item',
    category: 'other',
    hsn: '8413',
    unit: 'nos',
    specs: {},
  },
  'catalogue.kit.archive': { kitId: newId() },
  'catalogue.kit.create': {
    sku: 'REFUSED-KIT',
    name: 'Refused kit',
    components: [{ itemId: newId(), qty: '1' }],
  },
  'catalogue.kit.update': {
    kitId: newId(),
    sku: 'REFUSED-KIT',
    name: 'Refused kit',
    components: [{ itemId: newId(), qty: '1' }],
  },
  'catalogue.pump_curve.set': {
    itemId: newId(),
    points: [
      { flowLph: '0', headM: '50' },
      { flowLph: '1000', headM: '20' },
    ],
  },
  // A logo needs admin.entities.write, which no agent holds (the upload's permission is its
  // purpose's, files/purposes.ts).
  'files.upload.begin': {
    entityId: 1,
    purpose: 'entity_logo',
    name: 'Refused logo.png',
    contentType: 'image/png',
    size: 10,
    sha256: 'a'.repeat(64),
    bucket: 'local',
  },
  'files.upload.complete': {
    fileId: newId(),
    purpose: 'letterhead',
    stored: { size: 10, sha256: 'a'.repeat(64) },
  },
  'files.file.recheck': { olderThanMinutes: 10 },
  'integrations.dlq.replay': { eventId: newId() },
  'webhooks.event.replay': { inboxId: newId() },
  'platform.probe.run': {},
  'org.entity.update': { entityId: 1, brandName: 'Refused brand' },
  'org.channel.set': {
    entityId: 1,
    channel: 'call_promo_140',
    number: '+911400000999',
    verified: false,
  },
  'org.channel.archive': { entityId: 1, channelId: newId() },
  // The WhatsApp template registry decides what the platform may send in a company's name
  // (docs/03-roadmap-appendix/phase2.md §4): an Executive's, never an agent's.
  'messaging.template.register': {
    entityId: 1,
    name: 'refused_template',
    label: 'Refused template',
    category: 'utility',
  },
  // The milestone map decides which template the platform sends a customer for each update
  // (docs/03-roadmap-appendix/phase2.md §7.1): an Executive's, as the template registry is.
  'messaging.milestone.set': { entityId: 1, milestone: 'quote_sent', templateId: newId() },
  'crm.source.set': {
    entityId: 1,
    provider: 'website',
    externalId: 'refused.example',
    name: 'Refused site',
    pipelineId: newId(),
    fieldMap: {},
    consent: null,
  },
  'crm.source.archive': { entityId: 1, sourceId: newId() },
  'crm.ingest_key.create': {
    entityId: 1,
    label: 'Refused key',
    keyHash: 'b'.repeat(64),
    keyHint: 'abcd',
    sourceId: null,
  },
  'crm.ingest_key.revoke': { entityId: 1, keyId: newId() },
  'print.proof.request': { entityId: 1 },
  'pricing.list.approve': { priceListId: newId() },
  'pricing.list.archive': { priceListId: newId() },
  'pricing.list.create': { tierCode: 'retail', effectiveFrom: '2031-04-01' },
  'pricing.price.set': {
    priceListId: newId(),
    itemId: newId(),
    price: '1500.00',
    reason: 'Refused price edit',
  },
  'tax.composite.set': {
    segment: 'residential_rooftop',
    goodsSharePct: '70.00',
    servicesSharePct: '30.00',
    goodsRatePct: '5.00',
    servicesRatePct: '18.00',
    effectiveFrom: '2031-04-01',
  },
  'tax.rate.set': { hsn: '8413', ratePct: '18.00', effectiveFrom: '2031-04-01' },
  // Dealer credit decides which orders are held (SAL-07): Accounts enter it, the Executive
  // releases a hold; no agent does either.
  'sales.credit.release': { entityId: 1, orderId: newId(), reason: 'Refused release' },
  'sales.dealer_terms.set': {
    entityId: 1,
    accountId: newId(),
    creditLimit: '100000.00',
    creditDays: 30,
  },
  'sales.dealer_outstanding.record': {
    entityId: 1,
    accountId: newId(),
    outstanding: '1000.00',
    oldestUnpaidInvoiceDate: null,
    oldestUnpaidInvoiceNo: null,
    asOf: '2026-04-01',
  },
  // The Playbook (docs/03-roadmap-appendix/phase2.md §5.4): drafting and approving directives are
  // people's; no agent holds either grant.
  'knowledge.playbook.draft': {
    entityId: 1,
    type: 'faq',
    audience: 'staff',
    title: 'Refused rule',
    text: 'Refused rule text',
  },
  'knowledge.playbook.edit': {
    entityId: 1,
    directiveId: newId(),
    type: 'faq',
    audience: 'staff',
    title: 'Refused rule',
    text: 'Refused rule text',
  },
  // Ask the Business (docs/03-roadmap-appendix/phase2.md §4): a person's own conversation.
  'knowledge.ask.record': {
    conversationId: newId(),
    question: 'Refused question',
    answer: 'Refused answer',
    outcome: 'answered',
    unsourced: 0,
    cited: [],
    returned: [],
    model: null,
    costPaise: 0,
  },
  'knowledge.ask.delete': { conversationId: newId() },
  'knowledge.playbook.approve': { entityId: 1, directiveId: newId() },
  'knowledge.playbook.retire': { entityId: 1, directiveId: newId(), reason: 'Refused retire' },
  'knowledge.playbook.resolve_conflict': {
    entityId: 1,
    checkId: newId(),
    resolution: 'not_a_conflict',
    note: 'Refused note',
  },
  'knowledge.playbook.draft_from_file': {
    entityId: 1,
    knowledgeFileId: newId(),
    drafts: [
      {
        type: 'faq',
        audience: 'staff',
        title: 'Refused rule',
        text: 'Refused text',
        sourcePosition: 0,
      },
    ],
  },
  // Targets are what people are held to: a person sets them, never an agent.
  'sales.target.set': {
    entityId: 1,
    scope: 'caller',
    subjectId: newId(),
    metric: 'calls',
    period: 'day',
    startsOn: '2031-04-01',
    value: 20,
  },
  // U1: supplier quotes need procurement.rate.read, which no agent holds.
  ...U1_QUOTE_INPUTS,
  // J2: a company's lenders are kept by the Executive (admin.entities.write).
  ...J2_LENDER_INPUTS,
  // DP1: a person's privacy requests, the incidents and the grievance contact are the
  // Executive's (privacy.write), never an agent's.
  'privacy.request.log': {
    entityId: 1,
    kind: 'grievance',
    subject: { kind: 'lead', id: newId() },
    receivedOn: '2026-11-30',
    details: 'Refused request',
  },
  'privacy.request.start': { entityId: 1, requestId: newId() },
  'privacy.request.answer': { entityId: 1, requestId: newId(), answer: 'Refused answer' },
  'privacy.request.refuse': { entityId: 1, requestId: newId(), refusedReason: 'Refused' },
  'privacy.request.export': { entityId: 1, requestId: newId() },
  'privacy.request.erase': { entityId: 1, requestId: newId(), confirm: true },
  'privacy.incident.record': {
    entityId: 1,
    detectedAt: '2026-11-30T05:00:00.000Z',
    nature: 'Refused incident',
    recordsAffected: 1,
  },
  'privacy.incident.notify': {
    entityId: 1,
    incidentId: newId(),
    party: 'board',
    notifiedAt: '2026-11-30T05:00:00.000Z',
  },
  'privacy.incident.note': { entityId: 1, incidentId: newId(), note: 'Refused step' },
  'privacy.incident.close': { entityId: 1, incidentId: newId(), note: 'Refused close' },
  'privacy.contact.set': {
    entityId: 1,
    name: 'Refused officer',
    email: 'refused@shakti.test',
    phone: '9800000000',
  },
  // J6: a project's cost lines (finance.cost.read).
  ...J6_COST_INPUTS,
  // FN4: the monthly stock valuation check is Accounts', behind finance.cost.read.
  ...FN4_INPUTS,
  // FN5: Accounts' step of an expense claim needs finance.expense.verify (FIN-07).
  'finance.expense.claim.accounts_approve': FN5_INPUTS['finance.expense.claim.accounts_approve'],
};

/** The commands only people may call (`peopleOnly`), read from the registry. */
const PEOPLE_ONLY: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => command.peopleOnly === true)
  .sort((a, b) => a.name.localeCompare(b.name));

/** J5: a crew's lead, who must be among its members. */
const J5_PERSON = newId();

/** A valid input for each command for people only, so the refusal comes from the guard. */
const PEOPLE_ONLY_INPUTS: Record<string, unknown> = {
  // H1 stock ledger: hubs, bins and stock moved by hand are people's work in Phase 3.
  'inventory.hub.create': {
    code: 'REFUSED',
    name: 'Refused hub',
    kind: 'godown',
    stateCode: '08',
    pinCode: '302022',
  },
  'inventory.hub.update': {
    hubId: newId(),
    code: 'REFUSED',
    name: 'Refused hub',
    stateCode: '08',
    pinCode: '302022',
  },
  'inventory.hub.archive': { hubId: newId() },
  'inventory.bin.create': { hubId: newId(), code: 'REFUSED', kind: 'storage' },
  'inventory.bin.update': { binId: newId(), code: 'REFUSED' },
  'inventory.bin.archive': { binId: newId() },
  'inventory.stock.transfer': {
    entityId: 1,
    itemId: newId(),
    fromBinId: newId(),
    toBinId: newId(),
    qty: '1',
  },
  'inventory.stock.adjust': {
    entityId: 1,
    itemId: newId(),
    binId: newId(),
    adjustment: 'gain',
    qty: '1',
    note: 'Refused gain',
  },
  'inventory.stock.reverse': { entityId: 1, movementId: newId() },
  // H3 stock counts: counting, asking again and posting are people's work.
  'inventory.count.start': { entityId: 1, hubId: newId(), scope: 'hub' },
  'inventory.count.record': { countId: newId(), binId: newId(), itemId: newId(), qty: '1' },
  'inventory.count.recount': { countId: newId(), binId: newId(), itemId: newId() },
  'inventory.count.submit': { countId: newId() },
  'inventory.count.post': { countId: newId(), note: 'Refused count' },
  'inventory.count.cancel': { countId: newId(), cancelReason: 'Refused count' },
  // R3 warranty claims
  'inventory.warranty.raise': {
    entityId: 1,
    accountId: newId(),
    reportedFault: 'Refused claim',
  },
  'inventory.warranty.identify_serial': { entityId: 1, claimId: newId(), serialId: newId() },
  'inventory.warranty.reject': { entityId: 1, claimId: newId(), rejectedReason: 'Refused' },
  'inventory.warranty.settle': {
    entityId: 1,
    claimId: newId(),
    settlement: 'credit',
    creditAmount: '100.00',
  },
  'inventory.warranty.replace': {
    entityId: 1,
    claimId: newId(),
    fromBinId: newId(),
    replacementSerialNo: 'REFUSED-1',
  },
  'inventory.warranty.rma_raise': {
    entityId: 1,
    claimId: newId(),
    vendorId: newId(),
    supplierRmaRef: 'REFUSED',
  },
  // H2: a reservation is extended, released or moved by a person.
  'inventory.reservation.extend': {
    entityId: 1,
    reservationId: newId(),
    authority: 'stock',
    reason: 'Refused for agents',
  },
  'inventory.reservation.release': {
    entityId: 1,
    reservationId: newId(),
    reason: 'Refused for agents',
  },
  'inventory.reservation.move': { entityId: 1, reservationId: newId(), hubId: newId() },
  // F1: a feature flag and a person's phone are switched and signed out by people only.
  'admin.flag.set': INPUTS['admin.flag.set'],
  'field.device.revoke': { id: newId() },
  // D2 dispatch: making, picking, readying, recording the e-way bill of, sending, delivering and
  // cancelling a dispatch are people's work at the hub and in Accounts.
  'inventory.dispatch.create': {
    entityId: 1,
    kind: 'delivery',
    salesOrderId: newId(),
    hubId: newId(),
  },
  'inventory.dispatch.pick': {
    entityId: 1,
    dispatchId: newId(),
    lineId: newId(),
    qty: '1.000',
  },
  'inventory.dispatch.ready': { entityId: 1, dispatchId: newId() },
  'inventory.dispatch.eway_record': {
    entityId: 1,
    dispatchId: newId(),
    ewbNo: '281234567890',
    validFrom: '2026-11-29T06:00:00+05:30',
    validUntil: '2026-11-30T06:00:00+05:30',
    linkedRefType: 'challan',
    linkedRef: 'DC-REFUSED',
  },
  'inventory.dispatch.depart': { entityId: 1, dispatchId: newId() },
  'inventory.dispatch.deliver': {
    entityId: 1,
    dispatchId: newId(),
    arrivalPhotoFileId: newId(),
  },
  'inventory.dispatch.cancel': { entityId: 1, dispatchId: newId(), reason: 'Refused cancel' },
  // R2 returns and leftover stock: making, receiving, deciding, sending and cancelling a return,
  // and logging, using, putting back and writing off leftovers, are people's work at the hub.
  'inventory.return.create': {
    entityId: 1,
    kind: 'customer',
    dispatchId: newId(),
    reason: 'Refused return',
    lines: [{ sourceLineId: newId(), qty: '1' }],
  },
  'inventory.return.update': {
    entityId: 1,
    returnId: newId(),
    kind: 'supplier',
    reason: 'Refused return',
  },
  'inventory.return.receive': { entityId: 1, returnId: newId() },
  'inventory.return.dispose': {
    entityId: 1,
    returnId: newId(),
    lineId: newId(),
    decision: 'scrapped',
    qty: '1',
    note: 'Refused write-off',
  },
  'inventory.return.send': { entityId: 1, returnId: newId() },
  'inventory.return.cancel': {
    entityId: 1,
    returnId: newId(),
    kind: 'customer',
    reason: 'Refused cancel',
  },
  'inventory.surplus.log': {
    entityId: 1,
    source: 'dispatch',
    dispatchId: newId(),
    lines: [{ itemId: newId(), qty: '1' }],
  },
  'inventory.surplus.reuse': {
    entityId: 1,
    dispatchId: newId(),
    lineId: newId(),
    lots: [{ lotId: newId(), qty: '1' }],
  },
  'inventory.surplus.unhold': { entityId: 1, dispatchId: newId() },
  'inventory.surplus.scrap': {
    entityId: 1,
    lotId: newId(),
    qty: '1',
    reason: 'Refused write-off',
  },
  // J8: a serial's DCR certificate number is corrected by a person.
  'inventory.serial.dcr_certificate.set': {
    entityId: 1,
    serialIds: [newId()],
    certificateNo: 'DCR/REFUSED/1',
    reason: 'Refused correction',
  },
  // Q1 labels: printing a sheet of labels is a person's work at the hub.
  'inventory.label.print': { entityId: 1, labelKind: 'bin', ids: [newId()] },
  'inventory.label.reprint': {
    entityId: 1,
    labelKind: 'serial',
    ids: [newId()],
    note: 'Refused reprint',
  },
  // The Agent Inbox and agent settings: a person decides, never an agent (SECURITY §3.3).
  ...Object.fromEntries(
    [
      'agents.config.set',
      'agents.inbox.approve',
      'agents.inbox.complete',
      'agents.inbox.dismiss',
      'agents.inbox.edit',
      'agents.inbox.reject',
      'agents.killswitch.set',
      // AU1
      'agents.promotion.signoff',
    ].map((name) => [name, INPUTS[name]]),
  ),
  // AU1: a person's undo of what an agent did on its own, noted inside that person's command.
  'agents.reversal.note': {
    entityId: 1,
    actionType: 'crm.lead.qualification.set',
    resultId: newId(),
  },
  // The Caller Co-pilot's brief on demand: a person asks for it, never an agent (A2).
  'agents.brief.request': { entityId: 1, opportunityId: newId() },
  // The WhatsApp template the Co-pilot proposes: only the person approving it queues it (A2).
  'messaging.template.request': {
    entityId: 1,
    opportunityId: newId(),
    occasion: 'nurture',
    templateName: 'refused_template',
  },
  // The handover: a profile, a person's own presence and moving a leaving person's leads.
  'crm.caller_profile.set': {
    entityId: 1,
    userId: newId(),
    isConverter: true,
    maxOpen: null,
    languages: [],
    segments: [],
  },
  'crm.caller_profile.set_presence': { entityId: 1, presence: 'present' },
  'crm.lead.reassign_all': { entityId: 1, fromUserId: newId(), toUserId: null },
  'crm.referral_partner.create': {
    entityId: 1,
    name: 'Refused partner',
    phone: '9800000000',
  },
  'crm.note.add': { entityId: 1, accountId: newId(), body: 'Refused note' },
  // Routed work and a person's own notices, settings and browsers (docs/03-roadmap-appendix/phase1.md §8.1).
  'crm.enquiry.route': { entityId: 1, pipelineKey: 'farmer_pumps', phone: '9800000000' },
  // An enquiry typed in by a person: a lead, or routed work for a colleague's customer (ARCH-4).
  'crm.enquiry.take': {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Refused enquiry', phone: '9800000000' },
    account: { type: 'farm' },
  },
  'notifications.notice.read': { ids: [newId()] },
  'notifications.notice.read_all': {},
  'notifications.preferences.set': { types: [], quietFrom: null, quietTo: null },
  'notifications.push.subscribe': {
    endpoint: 'https://fcm.googleapis.com/fcm/send/refused',
    keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
  },
  'notifications.push.unsubscribe': { endpoint: 'https://fcm.googleapis.com/fcm/send/refused' },
  // Talk to Shakti is started by the person who speaks (docs/03-roadmap-appendix/phase2.md §7.5).
  'voice.session.start': { mode: 'ask', consentRecording: true },
  // VC1: a spoken request is filed by the person's own Command session, and confirmed or
  // discarded only by the person at the screen.
  'voice.command.propose': {
    actionType: 'crm.task.create',
    lead: 'Refused lead',
    person: 'self',
    kind: 'callback',
    date: '2097-03-10',
    time: '10:00',
  },
  'voice.command.confirm': { commandId: newId() },
  'voice.command.discard': { groupId: newId() },
  // Merges and decisions on duplicates (SECURITY §3.3: an agent only suggests a candidate).
  'crm.customer.merge': { entityId: 1, keptAccountId: newId(), mergedAccountId: newId() },
  'crm.customer.unmerge': { entityId: 1, mergeId: newId() },
  'crm.lead.merge': { entityId: 1, keptOpportunityId: newId(), mergedOpportunityId: newId() },
  'crm.duplicate.dismiss': { entityId: 1, candidateId: newId() },
  'crm.tag.create': { entityId: 1, name: 'Refused tag' },
  'crm.tag.archive': { tagId: newId() },
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null },
  'crm.sizing.record': {
    entityId: 1,
    opportunityId: newId(),
    sizing: {
      kind: 'rooftop',
      inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
    },
  },
  'calls.call.log': { entityId: 1, opportunityId: newId(), dispositionId: newId() },
  // Click-to-dial, a caller's own dial phone and listening to a recording (phase 2 design §6.3):
  // no agent holds calls.dial or calls.recording.listen, and only people may use them.
  'calls.call.dial': { entityId: 1, opportunityId: newId() },
  'calls.recording.play': { entityId: 1, providerCallId: newId() },
  'crm.caller_profile.set_dial_phone': { entityId: 1, phone: '+919800000000' },
  // The Knowledge Vault's files are added, read again and archived by people (docs/03-roadmap-appendix/phase1.md §8.4).
  'knowledge.file.add': {
    entityId: 1,
    fileId: newId(),
    title: 'Refused vault file',
    sensitivity: 'staff_ai_ok',
  },
  'knowledge.file.reindex': { entityId: 1, knowledgeFileId: newId() },
  'knowledge.file.archive': { entityId: 1, knowledgeFileId: newId() },
  // A recording's transcript is corrected by a person (K3).
  'knowledge.transcript.correct': {
    entityId: 1,
    knowledgeFileId: newId(),
    transcript: 'Refused correction',
  },
  // Orders, acceptance and dealer credit (docs/03-roadmap-appendix/phase1.md §8.3): a person's decisions.
  'sales.quote.accept': { entityId: 1, quoteId: newId(), signedFileId: newId() },
  'sales.order.create': {
    entityId: 1,
    accountId: newId(),
    lines: [{ itemId: newId(), qty: '1' }],
  },
  'sales.order.confirm': { entityId: 1, orderId: newId() },
  'sales.order.cancel': { entityId: 1, orderId: newId(), reason: 'Refused cancel' },
  ...Object.fromEntries(
    [
      'knowledge.playbook.draft',
      'knowledge.playbook.edit',
      'knowledge.playbook.approve',
      'knowledge.playbook.retire',
      'knowledge.playbook.resolve_conflict',
      'knowledge.playbook.draft_from_file',
      'knowledge.ask.record',
      'knowledge.ask.delete',
    ].map((name) => [name, INPUTS[name]]),
  ),
  ...Object.fromEntries(
    [
      'sales.credit.release',
      'sales.dealer_terms.set',
      'sales.dealer_outstanding.record',
      'sales.target.set',
      // Process again of a failed webhook delivery (P5): a person's decision.
      'webhooks.event.replay',
      'messaging.template.register',
      'messaging.milestone.set',
      // Where leads come in from, and the website keys (I1): an Executive's.
      'crm.source.set',
      'crm.source.archive',
      'crm.ingest_key.create',
      'crm.ingest_key.revoke',
    ].map((name) => [name, INPUTS[name]]),
  ),
  // Taking a WhatsApp chat over from the assistant, and giving it back, is a person's decision.
  'messaging.thread.hand_off': { entityId: 1, threadId: newId(), reason: 'request' },
  'messaging.thread.return_to_assistant': { entityId: 1, threadId: newId() },
  // The Concierge's draft is sent only by the person who approves it, never by an agent (A3).
  'messaging.reply.send': {
    entityId: 1,
    threadId: newId(),
    accountId: newId(),
    body: 'Thank you for writing to us.',
    draftedByAgentActionId: newId(),
  },
  // TC2: the connectors are an Executive's, and a held Tally snapshot is confirmed by Accounts.
  ...TC2_CONNECTOR_INPUTS,
  'tally.snapshot.confirm': { entityId: 1, snapshotId: newId() },
  // U1: the vendor master and supplier quotes are changed by people only.
  ...U1_QUOTE_INPUTS,
  'procurement.vendor.create': { name: 'Rajasthan Cables' },
  'procurement.vendor.update': { vendorId: newId(), name: 'Rajasthan Cables' },
  'procurement.vendor.archive': { vendorId: newId() },
  'procurement.vendor.contact.set': { vendorId: newId(), contacts: [] },
  'procurement.item_vendor.set': { vendorId: newId(), itemId: newId() },
  // J3: a person files, unfiles and opens a customer's documents, and an Executive sets the
  // requirements; the classifier's filing (J7) is the platform's own command.
  'documents.document.file': {
    entityId: 1,
    accountId: newId(),
    fileId: newId(),
    kind: 'identity_proof',
    requirementKey: 'identity_proof',
  },
  'documents.document.unfile': {
    entityId: 1,
    documentId: newId(),
    reason: 'Filed against the wrong step',
  },
  'documents.document.view': { entityId: 1, documentId: newId() },
  // Only people upload a file, whatever purpose an agent's grants would name (J3).
  'files.upload.begin': {
    entityId: 1,
    purpose: 'customer_document',
    name: 'Refused upload.pdf',
    contentType: 'application/pdf',
    size: 10,
    sha256: 'a'.repeat(64),
    bucket: 'local',
    accountId: newId(),
  },
  'documents.requirement.set': {
    entityId: 1,
    flow: 'standard',
    stepKey: 'survey',
    requirementKey: 'electricity_bill',
    mandatory: true,
    acceptedKinds: ['electricity_bill'],
    position: 1,
    active: true,
  },
  // J7: asking a customer for documents, and the company's trial, are people's alone.
  'documents.request.create': { entityId: 1, projectId: newId(), stepKey: 'survey' },
  'documents.trial.set': { entityId: 1, trial: false },
  'documents.intake.file': {
    entityId: 1,
    intakeId: newId(),
    kind: 'electricity_bill',
    requirementKey: null,
  },
  'documents.intake.reject': { entityId: 1, intakeId: newId(), reason: 'Refused reason' },
  'documents.intake.view': { entityId: 1, intakeId: newId() },
  // U2: purchase orders, goods receipts and reorder rules are changed by people only.
  ...U2_APPROVE_INPUTS,
  'procurement.po.create': {
    entityId: 1,
    vendorId: newId(),
    deliverToWarehouseId: newId(),
    lines: [{ itemId: newId(), qty: '10' }],
  },
  'procurement.po.update': { purchaseOrderId: newId(), notes: 'Deliver before noon' },
  'procurement.po.send': { purchaseOrderId: newId(), via: 'by_hand' },
  'procurement.po.cancel': { purchaseOrderId: newId(), reason: 'The vendor cannot supply' },
  'procurement.po.close': { purchaseOrderId: newId(), reason: 'The rest is not needed' },
  'procurement.grn.post': {
    purchaseOrderId: newId(),
    lines: [{ poLineId: newId(), qty: '1', serialNos: ['SN-0001'] }],
  },
  'procurement.grn.reverse': { receiptId: newId(), reason: 'Posted against the wrong order' },
  'procurement.reorder_rule.set': {
    entityId: 1,
    itemId: newId(),
    warehouseId: newId(),
    reorderLevel: '10',
    reorderQty: '20',
  },
  'procurement.reorder_rule.remove': { ruleId: newId() },
  // HR1: the staff list, HR's settings and leave are people's work only.
  'hr.employee.create': { entityId: 1, name: 'Staff member', joinedOn: '2030-01-01' },
  'hr.employee.update': {
    id: newId(),
    userId: null,
    name: 'Staff member',
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
    joinedOn: '2030-01-01',
  },
  'hr.employee.deactivate': { id: newId(), leftOn: '2031-01-01' },
  'hr.shift.set': {
    entityId: 1,
    name: 'Day',
    startTime: '09:30',
    endTime: '18:00',
    lunchMinutes: 30,
    graceMinutes: 10,
    weeklyOffDays: [7],
  },
  'hr.holiday.set': { entityId: 1, date: '2031-01-26', name: 'Republic Day' },
  'hr.leave_type.set': {
    entityId: 1,
    name: 'Casual',
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  },
  'hr.leave.request': {
    employeeId: newId(),
    leaveTypeId: newId(),
    fromDate: '2031-03-03',
    toDate: '2031-03-03',
  },
  'hr.leave.approve': { id: newId() },
  'hr.leave.reject': { id: newId() },
  'hr.leave.cancel': { id: newId() },
  'hr.leave.adjust': {
    employeeId: newId(),
    leaveTypeId: newId(),
    kind: 'grant',
    days: 1,
    reason: 'Opening balance',
  },
  // FN1: proformas, milestones by hand, waivers and payment terms are people's.
  'finance.proforma.issue': { entityId: 1, orderId: newId() },
  'finance.proforma.cancel': { entityId: 1, proformaId: newId(), reason: 'Wrong address' },
  'finance.milestone.plan': { entityId: 1, orderId: newId() },
  'finance.milestone.waive': { entityId: 1, milestoneId: newId(), reason: 'Settled in person' },
  // TC3 reconciliation
  'finance.recon.link': {
    entityId: 1,
    voucherId: newId(),
    refType: 'sales_order',
    refId: newId(),
  },
  'finance.recon.unlink': { entityId: 1, voucherId: newId() },
  // FN3: the ageing view's audited download.
  'finance.ageing.export': { entityId: 1, kind: 'all' },
  // RP1a: a report's audited download.
  'reports.report.export': { report: 'funnel', entityId: 1, filters: {} },
  // H4: a stock report's audited download.
  'inventory.report.export': { report: 'backorders', entityId: 1, filters: {} },
  'finance.terms.publish': {
    entityId: 1,
    segment: 'farmer_pumps',
    steps: [
      {
        key: 'advance',
        label: 'Advance',
        percent: '100.00',
        amount: null,
        dueRule: 'on_confirmation',
        dueDays: null,
        loanGate: 'none',
      },
    ],
  },
  // J1: projects are made, moved and staffed by people only in Phase 4; the Project Orchestrator's
  // declared grants wait for Phase 6, and no agent drafts a project.
  'projects.project.create': { entityId: 1, orderId: newId() },
  'projects.milestone.complete': { entityId: 1, projectId: newId(), milestoneKey: 'survey' },
  'projects.project.hold': { entityId: 1, projectId: newId(), reason: 'rain' },
  'projects.project.resume': { entityId: 1, projectId: newId() },
  'projects.project.complete': { entityId: 1, projectId: newId() },
  'projects.project.cancel': { entityId: 1, projectId: newId(), reason: 'withdrawn' },
  'projects.project.assign': { entityId: 1, projectId: newId(), ownerId: null, assigneeIds: [] },
  'projects.template.publish': {
    entityId: 1,
    segment: 'farmer_pumps',
    steps: [{ key: 'survey', title: 'Survey', requires: [] }],
  },
  // J11: a handover kit is asked for again, and a CMC renewed, by people only.
  'projects.handover.kit.prepare': { entityId: 1, projectId: newId() },
  'projects.cmc.renew': { entityId: 1, cmcId: newId(), years: 1 },
  // FN4: the monthly stock valuation check is Accounts'.
  ...FN4_INPUTS,
  // J2: lenders and customer loans are kept by people only.
  ...J2_LENDER_INPUTS,
  ...J2_LOAN_INPUTS,
  // J6: checklists, quality checks and cost lines are people's work in Phase 4.
  'projects.checklist.publish': {
    entityId: 1,
    segment: 'farmer_pumps',
    stepKey: 'install',
    items: [{ key: 'earthing', label: 'Earthing done', kind: 'yes_no' }],
  },
  'projects.qc.submit': {
    entityId: 1,
    projectId: newId(),
    milestoneKey: 'install',
    checklistId: newId(),
    answers: [{ key: 'earthing', value: true }],
  },
  'projects.qc.signoff': { entityId: 1, inspectionId: newId() },
  'projects.qc.reject': { entityId: 1, inspectionId: newId(), reason: 'Blurred photo' },
  ...J6_COST_INPUTS,
  // F4: offices are HR's; a check-in and an expense claim are a person's own, never an agent's.
  'hr.attendance.site.set': {
    entityId: 1,
    name: 'Head office',
    kind: 'office',
    lat: 28.0229,
    lng: 73.3119,
  },
  'hr.attendance.check_in': {
    id: newId(),
    entityId: 1,
    type: 'office_in',
    at: '2031-03-03T04:30:00.000Z',
    geo: { lat: 28.0229, lng: 73.3119, accuracyM: 10 },
    selfieFileId: newId(),
  },
  'finance.expense.claim.create': { id: newId(), entityId: 1, lines: [] },
  'finance.expense.claim.update': { id: newId(), entityId: 1, lines: [] },
  'finance.expense.claim.submit': { id: newId(), entityId: 1 },
  // FN5: no agent takes any step of a claim's approval or pays a month.
  ...FN5_INPUTS,
  // HR3: incentive rules, a month's confirmation and a cancel by hand are HR's.
  'hr.incentive.rule.publish': {
    entityId: 1,
    roleKey: 'tele_caller_lc',
    metric: 'orders',
    mode: 'flat',
    releaseOn: 'order_paid',
    effectiveFrom: '2099-01',
    slabs: [{ fromPct: '100', perUnit: '1.00' }],
  },
  'hr.incentive.rule.archive': {
    entityId: 1,
    roleKey: 'tele_caller_lc',
    metric: 'orders',
    effectiveFrom: '2099-01',
  },
  'hr.incentive.confirm_month': { entityId: 1, month: '2026-01' },
  'hr.incentive.cancel': { entityId: 1, accrualId: newId(), reason: 'Settled by credit note' },
  // HR4: the monthly sheet for the CA is made, recorded and downloaded by people alone.
  'hr.salary_sheet.issue': { entityId: 1, month: '2026-01', seenVersion: 0 },
  'hr.salary_sheet.file.record': {
    entityId: 1,
    sheetId: newId(),
    bucket: 'test',
    name: 'sheet.xlsx',
    size: 1,
    sha256: 'a'.repeat(64),
  },
  'hr.salary_sheet.download': { entityId: 1, month: '2026-10', sheetId: newId() },
  // HR2: a correction of a day and a review of check-ins are people's alone.
  'hr.regularisation.request': {
    employeeId: newId(),
    onDate: '2031-03-03',
    checkInAt: '2031-03-03T04:00:00.000Z',
    reason: 'Forgot to check in',
  },
  'hr.regularisation.approve': { id: newId() },
  'hr.regularisation.reject': { id: newId(), note: 'Was on leave' },
  'hr.regularisation.cancel': { id: newId() },
  'hr.attendance.review': { eventIds: [newId()], decision: 'accepted' },
  // J5: the Orchestrator only proposes a visit; confirming, moving, cancelling and recording one
  // done, the crews and people's time away are people's.
  'projects.slot.confirm': { entityId: 1, slotId: newId() },
  'projects.slot.move': {
    entityId: 1,
    slotId: newId(),
    engineerId: newId(),
    startsAt: '2097-03-10T04:30:00.000Z',
    endsAt: '2097-03-10T05:30:00.000Z',
  },
  'projects.slot.cancel': { entityId: 1, slotId: newId(), reason: 'customer away' },
  'projects.slot.done': { entityId: 1, slotId: newId(), note: null },
  // F3 field jobs in the app.
  'projects.survey.save': {
    entityId: 1,
    projectId: newId(),
    surveyId: newId(),
    answers: { roofAreaSqm: 40 },
    editedAt: { roofAreaSqm: '2026-11-30T05:30:00.000Z' },
  },
  'projects.survey.submit': { entityId: 1, projectId: newId(), surveyId: newId() },
  'projects.survey.photo.add': {
    entityId: 1,
    projectId: newId(),
    surveyId: newId(),
    photoId: newId(),
    fileId: newId(),
  },
  'projects.survey.photo.remove': {
    entityId: 1,
    projectId: newId(),
    surveyId: newId(),
    photoId: newId(),
  },
  'projects.handover.sign': {
    entityId: 1,
    projectId: newId(),
    signatureId: newId(),
    fileId: newId(),
    signerName: 'Customer at the site',
  },
  'inventory.dispatch.arrive': {
    entityId: 1,
    projectId: newId(),
    dispatchId: newId(),
    arrivalPhotoFileId: newId(),
  },
  'projects.crew.save': {
    entityId: 1,
    name: 'North crew',
    leadId: J5_PERSON,
    memberIds: [J5_PERSON],
  },
  'projects.unavailability.record': {
    entityId: 1,
    personId: newId(),
    startsAt: '2097-03-10T00:00:00.000Z',
    endsAt: '2097-03-11T00:00:00.000Z',
    kind: 'leave',
  },
  'projects.unavailability.remove': { entityId: 1, unavailabilityId: newId() },
  // HP1: feedback from the help panel is a person's own words.
  'help.feedback.submit': { entityId: 1, screen: 'leads', text: 'The filters are hard to find' },
  'help.guide.request': { entityId: 1 },
  // DP1: every privacy command but the worker's export record is a person's (the Executive's).
  ...Object.fromEntries(
    [
      'privacy.request.log',
      'privacy.request.start',
      'privacy.request.answer',
      'privacy.request.refuse',
      'privacy.request.export',
      'privacy.request.erase',
      'privacy.incident.record',
      'privacy.incident.notify',
      'privacy.incident.note',
      'privacy.incident.close',
      'privacy.contact.set',
    ].map((name) => [name, INPUTS[name]]),
  ),
  // J4 PM Surya Ghar and subsidy gates.
  'projects.subsidy.open': { entityId: 1, projectId: newId() },
  'projects.subsidy.application.update': {
    entityId: 1,
    projectId: newId(),
    portalApplicationNo: null,
    consumerNo: null,
    discom: null,
    sanctionedLoadKw: '3',
    loadEnhancementRequired: false,
    registeredOn: null,
    feasibilityApprovedOn: null,
    netMeterInstalledOn: null,
    inspectedOn: null,
  },
  'projects.subsidy.load.enhance': { entityId: 1, projectId: newId() },
  'projects.subsidy.survey.complete': { entityId: 1, projectId: newId() },
  'projects.subsidy.load.sanction': { entityId: 1, projectId: newId() },
  'projects.subsidy.registration.approve': { entityId: 1, projectId: newId() },
  'projects.subsidy.feasibility.approve': { entityId: 1, projectId: newId() },
  'projects.subsidy.agreement.sign': { entityId: 1, projectId: newId() },
  'projects.subsidy.material.deliver': { entityId: 1, projectId: newId() },
  'projects.subsidy.installation.complete': { entityId: 1, projectId: newId() },
  'projects.subsidy.qc.signoff': { entityId: 1, projectId: newId() },
  'projects.subsidy.net_meter.install': { entityId: 1, projectId: newId() },
  'projects.subsidy.credit': { entityId: 1, projectId: newId(), creditedOn: '2097-03-10' },
  'projects.subsidy.cancel': { entityId: 1, projectId: newId(), reason: 'customer withdrew' },
  'projects.subsidy.gate.submit': { entityId: 1, gateId: newId() },
  'projects.subsidy.gate.resubmit': { entityId: 1, gateId: newId() },
  'projects.subsidy.gate.approve': { entityId: 1, gateId: newId() },
  'projects.subsidy.gate.reject': { entityId: 1, gateId: newId(), reason: 'blurred bill' },
  // J10: a gate's pack for the electricity company is prepared by a person.
  'projects.subsidy.pack.prepare': { entityId: 1, gateId: newId() },
  // J9: booking a visit in one save (propose, then confirm) is a person's; an agent only proposes.
  'projects.visit.book': {
    entityId: 1,
    projectId: newId(),
    milestoneId: newId(),
    engineerId: newId(),
    startsAt: '2097-03-10T04:30:00.000Z',
    endsAt: '2097-03-10T05:30:00.000Z',
  }, // AG2: a late step's alert is marked Not needed by a person, never by the agent that raised it.
  'projects.sla.dismiss': { entityId: 1, alertId: newId(), reason: 'in_hand' },
};

describe('commands for people only', () => {
  it('are found in the registry, each with a valid input here', () => {
    // Both lists in the registry's order (localeCompare), which puts `hr.leave_type.set` before
    // `hr.leave.adjust` where a plain sort would not.
    expect(PEOPLE_ONLY.map((c) => c.name)).toEqual(
      Object.keys(PEOPLE_ONLY_INPUTS).sort((a, b) => a.localeCompare(b)),
    );
    for (const command of PEOPLE_ONLY) {
      expect({
        command: command.name,
        valid: command.input.safeParse(PEOPLE_ONLY_INPUTS[command.name]).success,
      }).toEqual({ command: command.name, valid: true });
    }
  });
});

describe('agent and system principals cannot call admin, cost, audit, integrations, tax, price, catalogue or CRM set-up commands', () => {
  it('finds the restricted commands in the registry, each with a valid input here', () => {
    expect(RESTRICTED.length).toBeGreaterThan(0);
    expect(RESTRICTED.map((c) => c.name)).toEqual(Object.keys(INPUTS).sort());
    for (const command of RESTRICTED) {
      const parsed = command.input.safeParse(INPUTS[command.name]);
      expect({ command: command.name, valid: parsed.success }).toEqual({
        command: command.name,
        valid: true,
      });
    }
  });

  it('no agent or system principal in the matrix holds a restricted permission', () => {
    for (const agent of SERVICES) {
      const held = grantsOf(agent)
        .map((g) => g.key)
        .filter(isRestricted);
      expect({ agent, held }).toEqual({ agent, held: [] });
    }
  });

  it('no agent or system role in the seeded database holds a restricted permission', async () => {
    // The matrices above are the seed's source; this reads what the seed actually wrote.
    const rows = await asMigrator(
      (m) => m<{ role: string; permission: PermissionKey }[]>`
        select r.key as role, rp.permission_key as permission
          from role_permissions rp
          join roles r on r.id = rp.role_id
         where r.key like 'agent:%' or r.key like 'system:%'
         order by r.key, rp.permission_key`,
    );
    // A role with no grant has no row, as the system principal has none yet.
    expect(new Set(rows.map((r) => r.role))).toEqual(
      new Set(SERVICES.filter((role) => grantsOf(role).length > 0)),
    );
    const [seeded] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from roles where key like 'agent:%' or key like 'system:%'`,
    );
    expect(seeded?.n).toBe(SERVICES.length);
    const held = rows.filter((r) => isRestricted(r.permission));
    expect(held).toEqual([]);
    for (const key of PRICE_AND_CATALOGUE_EDITS) {
      expect(rows.filter((r) => r.permission === key)).toEqual([]);
    }
  });

  it('holds price and catalogue edits to the restricted set', () => {
    for (const key of PRICE_AND_CATALOGUE_EDITS) expect(isRestricted(key)).toBe(true);
    expect(RESTRICTED.map((c) => c.name)).toContain('pricing.price.set');
  });

  for (const agent of SERVICES) {
    it(`${agent} is refused at the guard by every command for people only, even with its grants`, async () => {
      // The owner's decision of 30-09-2026 (SECURITY §3.3): only people record the sizing a
      // quote relies on. The principal is given every grant the command needs, so the refusal
      // can only come from the people rule.
      for (const command of PEOPLE_ONLY) {
        const base = principalFor(agent, [1]);
        const principal = {
          ...base,
          permissions: [
            ...base.permissions,
            ...needs(command).map((key) => ({ key, scope: 'all' as const })),
          ],
        };
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, PEOPLE_ONLY_INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, error }).toMatchObject({
          command: command.name,
          error: { code: 'forbidden', details: { reason: 'people_only' } },
        });
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });

    it(`${agent} is refused at the guard by every restricted command`, async () => {
      // principalFor, not createTestPrincipal: an agent principals row would change the agent
      // count the fail-closed suite checks.
      const principal = principalFor(agent, [1]);
      for (const command of RESTRICTED) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, error }).toMatchObject({
          command: command.name,
          error: { code: 'forbidden' },
        });
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });
  }
});

/**
 * SECURITY §3.3: agents never write the customer master; no agent holds `crm.account.write`.
 * Every command that needs it, read from the registry, refuses every agent at the guard: the
 * lead form, imports, the customer edits and the consents of Account 360 (docs/03-roadmap-appendix/phase1.md
 * §6.5), and the upload of a consent's proof (the `consent_evidence` purpose names it).
 */
const CUSTOMER_WRITES: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => needs(command).includes('crm.account.write'))
  .sort((a, b) => a.name.localeCompare(b.name));

const CUSTOMER = { entityId: 1, accountId: newId() };
const CUSTOMER_INPUTS: Record<string, unknown> = {
  'crm.account.update': { ...CUSTOMER, name: 'Refused customer name' },
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null },
  'crm.contact.update': { ...CUSTOMER, contactId: newId(), name: 'Refused contact name' },
  'crm.consent.record': {
    ...CUSTOMER,
    contactId: newId(),
    channel: 'call',
    purpose: 'service',
    source: 'verbal',
    textVersion: 'v1',
    givenAt: '2026-01-01T00:00:00Z',
  },
  'crm.consent.withdraw': { ...CUSTOMER, consentId: newId() },
  'crm.lead.create': {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Refused lead', phone: '9800000000' },
    account: { type: 'farm' },
  },
  'crm.site.upsert': { ...CUSTOMER, type: 'borewell', village: 'Refused village' },
  // A referral partner made with no lead (owner, 05-10-2026).
  'crm.referral_partner.create': {
    entityId: 1,
    name: 'Refused partner',
    phone: '9800000000',
    code: 'AGENT124',
  },
  // Routed work for a colleague's customer (docs/03-roadmap-appendix/phase1.md §8.1).
  'crm.enquiry.route': { entityId: 1, pipelineKey: 'farmer_pumps', existingAccountId: newId() },
  'crm.enquiry.take': {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Refused enquiry', phone: '9800000000' },
    account: { type: 'farm' },
  },
  // A merge moves one customer's records to another (D1).
  'crm.customer.merge': { entityId: 1, keptAccountId: newId(), mergedAccountId: newId() },
  'crm.customer.unmerge': { entityId: 1, mergeId: newId() },
  // The proof of a consent, uploaded before the consent names it.
  'files.upload.begin': {
    entityId: 1,
    purpose: 'consent_evidence',
    name: 'Refused consent form.pdf',
    contentType: 'application/pdf',
    size: 10,
    sha256: 'a'.repeat(64),
    bucket: 'local',
  },
  'files.upload.complete': {
    fileId: newId(),
    purpose: 'consent_evidence',
    stored: { size: 10, sha256: 'a'.repeat(64) },
  },
  // An import makes customers the way the lead form does.
  'imports.job.commit': { entityId: 1, jobId: newId() },
  'imports.job.commit_batch': { entityId: 1, jobId: newId() },
  // J2: a customer's loan is recorded and moved on by a person (crm.account.write).
  ...J2_LOAN_INPUTS,
};

describe('agent principals never write the customer master (SECURITY §3.3)', () => {
  it('finds the customer writes in the registry, each with a valid input here', () => {
    expect(CUSTOMER_WRITES.map((c) => c.name)).toEqual(Object.keys(CUSTOMER_INPUTS).sort());
    for (const command of CUSTOMER_WRITES) {
      expect({
        command: command.name,
        valid: command.input.safeParse(CUSTOMER_INPUTS[command.name]).success,
      }).toEqual({ command: command.name, valid: true });
    }
  });

  it('no agent holds crm.account.write', () => {
    for (const agent of AGENTS) {
      const held = AGENT_MATRIX[agent].filter((g) => g.key === 'crm.account.write');
      expect({ agent, held }).toEqual({ agent, held: [] });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard by every customer write`, async () => {
      const principal = principalFor(agent, [1]);
      for (const command of CUSTOMER_WRITES) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, CUSTOMER_INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });
  }
});

/**
 * Every command of the customer timeline slice (docs/03-roadmap-appendix/phase1.md §6.5), for every agent: a
 * command the agent lacks a permission for, or one for people only (`peopleOnly`: notes and making
 * or archiving tags, SECURITY §3.3), is refused at the guard; any other passes the guard and then
 * finds nothing to change (the inputs name no real row). The Co-pilot's follow-up tasks and the
 * Triage agent's tags on leads are the ones that pass.
 */
const TIMELINE_INPUTS: Record<string, unknown> = {
  'crm.task.create': {
    entityId: 1,
    opportunityId: newId(),
    kind: 'follow_up',
    dueAt: '2031-01-01T10:00:00Z',
  },
  'crm.task.complete': { entityId: 1, taskId: newId() },
  'crm.task.reschedule': { entityId: 1, taskId: newId(), dueAt: '2031-01-01T10:00:00Z' },
  'crm.task.cancel': { entityId: 1, taskId: newId() },
  'crm.tag.create': { entityId: 1, name: 'Refused tag' },
  'crm.tag.archive': { tagId: newId() },
  'crm.lead.tag': { entityId: 1, opportunityId: newId(), tagId: newId() },
  'crm.lead.untag': { entityId: 1, opportunityId: newId(), tagId: newId() },
  'crm.note.add': { ...CUSTOMER, body: 'Refused note' },
  ...CUSTOMER_INPUTS,
};
const TIMELINE_COMMANDS = [
  'crm.task.create',
  'crm.task.complete',
  'crm.task.reschedule',
  'crm.task.cancel',
  'crm.tag.create',
  'crm.tag.archive',
  'crm.lead.tag',
  'crm.lead.untag',
  'crm.note.add',
  'crm.account.update',
  'crm.contact.update',
  'crm.site.upsert',
  'crm.consent.record',
  'crm.consent.withdraw',
];

describe('agent principals and the customer timeline commands', () => {
  const byName = commands as Record<string, AnyCommand>;

  it('has an input for each command, and each is registered', () => {
    for (const name of TIMELINE_COMMANDS) {
      const command = byName[name];
      expect({ name, registered: command !== undefined }).toEqual({ name, registered: true });
      expect({ name, valid: command?.input.safeParse(TIMELINE_INPUTS[name]).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard exactly where it lacks a permission or the command is for people`, async () => {
      const principal = principalFor(agent, [1]);
      const held = AGENT_MATRIX[agent];
      for (const name of TIMELINE_COMMANDS) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const holds = [
          { permission: command.permission, minScope: command.minScope ?? 'own' },
          ...(command.alsoRequires ?? []),
        ].every((need) =>
          held.some(
            (g) =>
              g.key === need.permission &&
              ['own', 'team', 'entity', 'all'].indexOf(g.scope) >=
                ['own', 'team', 'entity', 'all'].indexOf(need.minScope),
          ),
        );
        const refusedAtGuard = command.peopleOnly === true || !holds;
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, TIMELINE_INPUTS[name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ name, guard: failureOf(error)?.stage === 'guard' }).toEqual({
          name,
          guard: refusedAtGuard,
        });
      }
    });
  }

  it('lets the Co-pilot add follow-up tasks and the Triage agent tag leads, never make tags or notes', () => {
    const passes = (agent: AgentRoleKey, name: string) => {
      const command = byName[name];
      const held = AGENT_MATRIX[agent].map((g) => g.key);
      return (
        command !== undefined &&
        command.peopleOnly !== true &&
        needs(command).every((k) => held.includes(k))
      );
    };
    expect(passes('agent:copilot', 'crm.task.create')).toBe(true);
    expect(passes('agent:triage', 'crm.lead.tag')).toBe(true);
    for (const agent of AGENTS) {
      expect(passes(agent, 'crm.note.add')).toBe(false);
      expect(passes(agent, 'crm.tag.create')).toBe(false);
      expect(passes(agent, 'crm.tag.archive')).toBe(false);
    }
  });
});

describe('agent principals cannot upload a file of any purpose', () => {
  for (const agent of AGENTS) {
    it(`${agent} is refused files.upload.begin for every purpose`, async () => {
      const principal = principalFor(agent, [1]);
      for (const purpose of FILE_PURPOSES) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(
            beginUpload,
            { context, audit, outbox },
            {
              entityId: 1,
              purpose,
              name: 'Refused upload.pdf',
              contentType:
                purpose === 'signature'
                  ? 'image/png'
                  : purpose === 'attendance_selfie'
                    ? 'image/jpeg'
                    : 'application/pdf',
              size: 10,
              sha256: 'a'.repeat(64),
              bucket: 'local',
              // J3: a customer document names its customer.
              ...(purpose === 'customer_document' ? { accountId: newId() } : {}),
            },
          ),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // An import file never comes through this door at all; every other purpose stops at the
        // guard, before anything is recorded.
        const expected =
          purpose === 'import'
            ? { purpose, code: 'validation_failed', stage: 'input' }
            : { purpose, code: 'forbidden', stage: 'guard' };
        expect({
          purpose,
          code: (error as { code?: string } | undefined)?.code,
          stage: failureOf(error)?.stage,
        }).toEqual(expected);
      }
    });
  }
});

describe("agent principals cannot run the platform's own work: the file checks, the nightly rescoring and the quote expiry", () => {
  const CHECKS: Record<string, unknown> = {
    // TC2: a Tally connector's own calls, its principal's alone (tally.connector.sync).
    'tally.batch.ingest': {
      entityId: 1,
      batch: {
        company: 'Refused company',
        entityCode: 'SS',
        fromAlterId: 0,
        maxAlterId: 0,
        vouchers: [],
        ledgers: [],
      },
    },
    'tally.snapshot.record': {
      entityId: 1,
      snapshot: {
        company: 'Refused company',
        entityCode: 'SS',
        asOf: '2026-11-27T00:00:00.000Z',
        fromDate: '2026-04-01',
        voucherGuids: [],
      },
    },
    'tally.heartbeat.record': {
      heartbeat: {
        connectorVersion: '1.0.0',
        tallyVersion: 'TallyPrime',
        companies: [{ name: 'Refused company', lastAlterId: 0, reachable: true }],
        queueDepth: 0,
      },
    },
    'tally.connector.record_alert': { connectorId: newId(), alert: 'silent' },
    'crm.lead.score_refresh': { entityId: 1, afterId: null },
    'crm.duplicate.scan': { entityId: 1, afterId: null },
    'sales.quote.expire': { entityId: 1, afterId: null },
    'crm.lead.anonymise': { entityId: 1, after: null },
    'crm.source.record_questions': { entityId: 1, sourceId: newId(), questions: [] },
    'crm.lead.ingest': {
      entityId: 1,
      channel: 'meta_ads',
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Refused lead', phone: '+919812345678' },
    },
    'crm.phone.dnd_record': {
      entityId: 1,
      contactPhoneId: newId(),
      e164: '+919812345678',
      onDnd: false,
      checkedAt: '2026-11-13T05:30:00.000Z',
    },
    'notifications.event.notify': {
      event: 'crm.duplicate.found',
      entityId: 1,
      eventId: newId(),
      candidateId: newId(),
    },
    'notifications.due.scan': { entityId: 1 },
    'notifications.push.record': { entityId: 1, outcomes: [], gone: [], delivered: [] },
    'sales.quote.pdf.attach': { entityId: 1, quoteId: newId(), fileId: newId() },
    'files.file.mark_scanned': { entityId: 1, fileId: newId(), verdict: 'no_threats_found' },
    'files.file.mark_ready': {
      entityId: 1,
      fileId: newId(),
      sanitising: 'pdf_checked',
      stored: {
        key: '1/quote_pdf/x.pdf',
        contentType: 'application/pdf',
        size: 1,
        sha256: 'a'.repeat(64),
      },
    },
    'files.file.continue_check': { entityId: 1, fileId: newId(), maskedPages: 1 },
    'files.file.reject': { entityId: 1, fileId: newId(), reason: 'file_infected' },
    'crm.opportunity.hand_over': {
      entityId: 1,
      opportunityId: newId(),
      eventId: newId(),
      stageId: newId(),
      eventAt: new Date().toISOString(),
      cursor: null,
    },
    'knowledge.file.record_index': {
      entityId: 1,
      knowledgeFileId: newId(),
      outcome: 'failed',
      reason: 'knowledge_unreadable',
    },
    'knowledge.file.record_transcript': {
      entityId: 1,
      knowledgeFileId: newId(),
      transcript: 'Refused transcript',
    },
    // The calls' platform work (T3, A2): a provider's status report, the recording and the
    // Co-pilot's transcript of a call, and their removal.
    'calls.provider_call.record': { entityId: 1, providerCallId: newId(), status: 'completed' },
    'calls.recording.attach': {
      entityId: 1,
      providerCallId: newId(),
      fileId: newId(),
      bucket: 'refused',
      key: '1/call_recording/x.wav',
      contentType: 'audio/wav',
      size: 1,
      sha256: 'a'.repeat(64),
    },
    'calls.recording.delete': { entityId: 1, fileId: newId() },
    'calls.transcript.reserve': {
      entityId: 1,
      providerCallId: newId(),
      fileId: newId(),
      bucket: 'refused',
      key: '1/call_transcript/x.txt',
      size: 1,
      sha256: 'a'.repeat(64),
    },
    'calls.transcript.attach': {
      entityId: 1,
      providerCallId: newId(),
      fileId: newId(),
      bucket: 'refused',
      key: '1/call_transcript/x.txt',
      size: 1,
      sha256: 'a'.repeat(64),
    },
    // A quote accepted on WhatsApp, a customer update sent and the platform's own answers on a chat
    // (docs/03-roadmap-appendix/phase2.md §7.1): the platform's alone, never an agent's.
    'sales.quote.accept_remote': {
      entityId: 1,
      quoteId: newId(),
      threadId: newId(),
      acceptedVia: 'whatsapp_reply',
    },
    'messaging.milestone.send': {
      entityId: 1,
      milestone: 'order_confirmed',
      subjectKind: 'sales_order',
      subjectId: newId(),
      values: ['SO-1', 'Rs 1'],
    },
    'messaging.answer.queue': {
      entityId: 1,
      threadId: newId(),
      messageId: newId(),
      answer: { kind: 'text', body: 'Refused answer' },
    },
    // A customer's call to a company's IVR or missed-call number (T4): the platform's record.
    'calls.inbound_call.record': {
      entityId: 1,
      series: 'missed_call',
      callSid: 'refused-call-sid',
      from: '+919812345678',
    },
    // The Realtime wake-up of the person a ringing call waits for (T4).
    'calls.ringing.signal': { entityId: 1, userId: newId(), providerCallId: newId() },
    // W2: WhatsApp files removed after the retention period, and the sweep of keys no file names.
    'messaging.media.expire': { entityId: 1, messageIds: [newId()], failed: 0 },
    'messaging.media.record_orphans': {
      entityId: 1,
      startedAt: '2026-11-20T06:00:00.000Z',
      removed: 0,
      failed: 0,
    },
    // H2: the backorder fill and the daily reservation scan, the platform's alone.
    'inventory.reservation.fill': { entityId: 1, itemId: newId() },
    'inventory.reservation.scan': { entityId: 1 },
    // D2: the hourly e-way bill watch and the challan's PDF on its challan, the platform's alone.
    'inventory.eway.watch': { entityId: 1 },
    'inventory.challan.pdf.attach': { entityId: 1, challanId: newId(), fileId: newId() },
    // J1: a project drafted from a confirmed order, the platform's alone.
    'projects.project.draft': { entityId: 1, orderId: newId() },
    // J1: the project of a cancelled order, closed or kept by the platform alone.
    'projects.project.cancel_for_order': { entityId: 1, orderId: newId() },
    // J7: a customer's WhatsApp document, taken in, kept masked and filed or queued by the
    // platform alone, and the ask for documents it sends.
    'documents.request.deliver': { entityId: 1, requestId: newId(), documents: 'Refused words' },
    'documents.intake.receive': { entityId: 1, fileId: newId() },
    'documents.intake.scan': { entityId: 1, intakeId: newId() },
    'documents.intake.mask': {
      entityId: 1,
      intakeId: newId(),
      fileId: newId(),
      stored: {
        bucket: 'refused',
        key: '1/customer_document/x.jpg',
        contentType: 'image/jpeg',
        size: 1,
        sha256: 'a'.repeat(64),
      },
    },
    'documents.intake.classify': {
      entityId: 1,
      intakeId: newId(),
      answer: { kind: 'electricity_bill', confidence: 0.9 },
    },
    // J9: the visit reminders the day before, the platform's alone.
    'projects.visit.remind': { entityId: 1 },
    // AU1: the nightly demotion check, the platform's alone.
    'agents.autonomy.demote_check': { entityId: 1 },
    // HR3: a month's close and the incentive ledger's moves on their events, the platform's alone.
    'hr.incentive.close': { entityId: 1, month: '2026-01' },
    'hr.incentive.release': { entityId: 1, orderId: newId(), eventId: newId() },
    'hr.incentive.withdraw': { entityId: 1, orderId: newId(), eventId: newId() },
    'hr.incentive.cancel_order': { entityId: 1, orderId: newId(), eventId: newId() },
    'hr.incentive.copy_partner': { entityId: 1, commissionAccrualId: newId(), eventId: newId() },
  };

  it('the Concierge holds exactly its own-scope grants: no cost, price, sales or platform-only grant', () => {
    // A3 (docs/03-roadmap-appendix/phase2.md §4): `own` is the one thread its run is bound to.
    const held = AGENT_MATRIX['agent:concierge'];
    expect(held.map((g) => `${g.key}:${g.scope}`).sort()).toEqual([
      'crm.account.read:own',
      'crm.lead.read:own',
      'crm.lead.write:own',
      'documents.write:own',
      'messaging.send:own',
      // J9: its visit tool, for the chat its run is bound to.
      'projects.visit.propose:own',
    ]);
    for (const g of held) {
      expect({
        key: g.key,
        refused:
          isRestricted(g.key) ||
          PLATFORM_ONLY_PERMISSIONS.includes(g.key) ||
          g.key.startsWith('sales.') ||
          g.key.startsWith('pricing.') ||
          g.key.startsWith('procurement.') ||
          g.key.startsWith('finance.') ||
          g.key.startsWith('knowledge.'),
      }).toEqual({ key: g.key, refused: false });
    }
  });

  it('no agent in the matrix holds a platform-only permission, which only the worker principal may', () => {
    for (const agent of AGENTS) {
      expect(AGENT_MATRIX[agent].filter((g) => PLATFORM_ONLY_PERMISSIONS.includes(g.key))).toEqual(
        [],
      );
    }
  });

  it('runs every check and the rescoring with nothing but platform-only permissions', () => {
    for (const name of Object.keys(CHECKS)) {
      const command = (commands as Record<string, AnyCommand>)[name];
      if (command === undefined) throw new Error(`no command ${name}`);
      expect({
        name,
        needs: needs(command).filter((k) => !PLATFORM_ONLY_PERMISSIONS.includes(k)),
      }).toEqual({ name, needs: [] });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard by every file check and the rescoring`, async () => {
      const principal = principalFor(agent, [1]);
      for (const [name, input] of Object.entries(CHECKS)) {
        const command = (commands as Record<string, AnyCommand>)[name];
        if (command === undefined) throw new Error(`no command ${name}`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ name, code: (error as { code?: string } | undefined)?.code }).toEqual({
          name,
          code: 'forbidden',
        });
        expect(failureOf(error)?.stage).toBe('guard');
      }
    });
  }
});

/**
 * The WhatsApp Concierge's visit tool (J9, docs/03-roadmap-appendix/phase4.md §4, §8.2): only the
 * Concierge offers a chat's customer free times and records their pick as a proposed visit
 * (`projects.visit.propose`, its alone and agent-only); every other agent and the workers are
 * refused both at the guard, and the Concierge holds no schedule, project, cost or platform-only
 * grant, so it books, confirms, moves and cancels nothing.
 */
describe('the Concierge’s visit tool', () => {
  const byName = commands as Record<string, AnyCommand>;
  const TOOL_INPUTS: Record<string, unknown> = {
    'projects.visit.offer': { entityId: 1, threadId: newId(), projectId: newId() },
    'projects.visit.propose': { entityId: 1, threadId: newId(), offerId: newId() },
    // The review's finding 1: the offer bound to the reply that carries it.
    'projects.visit.bind': { entityId: 1, threadId: newId(), batchId: newId(), actionId: newId() },
  };

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(TOOL_INPUTS)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused both at the guard, but the Concierge passes to its chat binding`, async () => {
      const principal = principalFor(role, [1]);
      for (const [name, input] of Object.entries(TOOL_INPUTS)) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // The Concierge passes the guard, then is refused: its run here is bound to no chat.
        if (role === 'agent:concierge') {
          expect({ role, name, error }).toMatchObject({
            role,
            name,
            error: { code: 'forbidden', details: { reason: 'visit_thread_unbound' } },
          });
          expect(failureOf(error)?.stage).not.toBe('guard');
        } else {
          expect({ role, name, error }).toMatchObject({ role, name, error: { code: 'forbidden' } });
          expect(failureOf(error)?.stage).toBe('guard');
        }
      }
    });
  }

  it('gives projects.visit.propose to the Concierge alone, which holds no schedule or project grant', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'projects.visit.propose');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:concierge' });
    }
    const held = AGENT_MATRIX['agent:concierge'].map((g) => g.key);
    for (const key of [
      'projects.read',
      'projects.write',
      'projects.schedule.write',
      'projects.reminders.process',
    ] as const) {
      expect(held).not.toContain(key);
    }
  });
});

/**
 * The Project Orchestrator (AG2, docs/03-roadmap-appendix/phase6.md §5, the run file's point 10):
 * it proposes visits and raises late steps through commands it may run, and nothing later. A
 * visit's confirmation, move, cancellation and record of being done, a step's completion, a
 * document's filing or rejection, J9's visit tool, booking and reminders, a request for documents
 * and the dismissal of an alert are each refused it at the guard, whatever its grants.
 */
describe('the Project Orchestrator', () => {
  const byName = commands as Record<string, AnyCommand>;
  const REFUSED: Record<string, unknown> = {
    'projects.slot.confirm': PEOPLE_ONLY_INPUTS['projects.slot.confirm'],
    'projects.slot.move': PEOPLE_ONLY_INPUTS['projects.slot.move'],
    'projects.slot.cancel': PEOPLE_ONLY_INPUTS['projects.slot.cancel'],
    'projects.slot.done': PEOPLE_ONLY_INPUTS['projects.slot.done'],
    'projects.milestone.complete': PEOPLE_ONLY_INPUTS['projects.milestone.complete'],
    'documents.intake.file': PEOPLE_ONLY_INPUTS['documents.intake.file'],
    'documents.intake.reject': PEOPLE_ONLY_INPUTS['documents.intake.reject'],
    'documents.request.create': PEOPLE_ONLY_INPUTS['documents.request.create'],
    'projects.visit.book': PEOPLE_ONLY_INPUTS['projects.visit.book'],
    'projects.visit.offer': { entityId: 1, threadId: newId(), projectId: newId() },
    'projects.visit.propose': { entityId: 1, threadId: newId(), offerId: newId() },
    'projects.visit.bind': { entityId: 1, threadId: newId(), batchId: newId(), actionId: newId() },
    'projects.visit.remind': { entityId: 1 },
    'projects.sla.dismiss': PEOPLE_ONLY_INPUTS['projects.sla.dismiss'],
  };

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(REFUSED)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  it('is refused each of them at the guard, run as itself', async () => {
    const principal = principalFor('agent:orchestrator', [1]);
    for (const [name, input] of Object.entries(REFUSED)) {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      const error: unknown = await asPrincipal(principal, (context) =>
        runCommand(command, { context, audit, outbox }, input),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ name, error }).toMatchObject({ name, error: { code: 'forbidden' } });
      expect({ name, stage: failureOf(error)?.stage }).toEqual({ name, stage: 'guard' });
    }
  });

  it('holds its declared grants only: no cost, rate, sensitive document, messaging or price grant', () => {
    expect(AGENT_MATRIX['agent:orchestrator'].map((g) => `${g.key}:${g.scope}`).sort()).toEqual([
      'documents.write:entity',
      'projects.read:entity',
      'projects.schedule.write:entity',
      'projects.write:entity',
    ]);
  });
});

/**
 * The Caller Co-pilot's commands (A2, docs/03-roadmap-appendix/phase2.md §4, §7.3): only the
 * Co-pilot records briefs and call summaries (`agents.note.write`, its alone), and no agent queues
 * the WhatsApp template it proposes; every other agent and the workers are refused. The Co-pilot
 * holds no cost, price, `sales.*`, `calls.dial`, `calls.recording.listen` or platform-only grant.
 */
describe('the Caller Co-pilot’s commands', () => {
  const byName = commands as Record<string, AnyCommand>;
  const lead = newId();
  const COPILOT_INPUTS: Record<string, unknown> = {
    'agents.note.record': {
      entityId: 1,
      opportunityId: lead,
      kind: 'brief',
      body: 'Wants a 5 HP pump before sowing.',
    },
    'messaging.template.request': {
      entityId: 1,
      opportunityId: lead,
      occasion: 'nurture',
      templateName: 'refused_template',
    },
  };

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(COPILOT_INPUTS)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused both, but the Co-pilot reaches the lead for its note`, async () => {
      const principal = principalFor(role, [1]);
      for (const [name, input] of Object.entries(COPILOT_INPUTS)) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // The Co-pilot passes the guard and the checks of its note, then finds no such lead.
        const expected =
          role === 'agent:copilot' && name === 'agents.note.record'
            ? { code: 'not_found', details: { reason: 'lead_missing' } }
            : { code: 'forbidden' };
        expect({ role, name, error }).toMatchObject({ role, name, error: expected });
      }
    });
  }

  it('gives agents.note.write to the Co-pilot alone, and the Co-pilot none of the forbidden grants', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'agents.note.write');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:copilot' });
    }
    const held = AGENT_MATRIX['agent:copilot'].map((g) => g.key);
    for (const key of held) {
      expect({ key, forbidden: isRestricted(key) }).toEqual({ key, forbidden: false });
      expect({ key, platform: PLATFORM_ONLY_PERMISSIONS.includes(key) }).toEqual({
        key,
        platform: false,
      });
      expect(key.startsWith('sales.') || key === 'pricing.read').toBe(false);
    }
    expect(held).not.toContain('calls.dial');
    expect(held).not.toContain('calls.recording.listen');
  });
});

/**
 * The Chief of Staff's briefing (AG3, docs/runs/phase6/ag3-chief-of-staff.md points 3 and 7): only
 * the Chief records a briefing (`agents.briefing.write`, its alone), and only for a run it recorded
 * itself; every other agent and the workers are refused. The Chief holds `reports.read` and its
 * agent-only write beside its declared reads, and never `finance.read`, a cost or a rate grant.
 */
describe('the Chief of Staff’s briefing', () => {
  const byName = commands as Record<string, AnyCommand>;
  const BRIEFING = {
    entityId: 1,
    briefingDate: '2000-01-02',
    narrative: 'Nothing is waiting this morning.',
    facts: {},
    agentRunId: newId(),
  };

  it('has a valid input, and is registered', () => {
    expect(byName['agents.briefing.record']?.input.safeParse(BRIEFING).success).toBe(true);
  });

  for (const role of SERVICES) {
    it(`${role} is refused a briefing of a run it did not record`, async () => {
      const command = byName['agents.briefing.record'];
      if (command === undefined) throw new Error('agents.briefing.record is not registered');
      const error: unknown = await asPrincipal(principalFor(role, [1]), (context) =>
        runCommand(command, { context, audit, outbox }, BRIEFING),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ role, error }).toMatchObject({ role, error: { code: 'forbidden' } });
    });
  }

  it('gives agents.briefing.write to the Chief alone, and the Chief none of the forbidden grants', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'agents.briefing.write');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:chief' });
    }
    const held = AGENT_MATRIX['agent:chief'].map((g) => `${g.key}:${g.scope}`).sort();
    expect(held).toEqual(
      [
        'agents.briefing.write:entity',
        'crm.account.read:entity',
        'crm.lead.read:entity',
        'inventory.stock.read:entity',
        'projects.read:entity',
        'reports.read:entity',
      ].sort(),
    );
    for (const key of AGENT_MATRIX['agent:chief'].map((g) => g.key)) {
      expect({ key, forbidden: isRestricted(key) }).toEqual({ key, forbidden: false });
    }
    for (const key of ['finance.read', 'finance.cost.read', 'procurement.rate.read'] as const) {
      expect(AGENT_MATRIX['agent:chief'].some((g) => g.key === key)).toBe(false);
    }
  });
});

describe('a voice session (SECURITY §3.4)', () => {
  it('is refused at the guard by every command for people only, even with its grants', async () => {
    // A voice session acts as its person but is not the person at a keyboard: an Executive's own
    // session, given every grant each command needs, is refused by the people rule alone.
    const voice = await createTestVoicePrincipal('executive', [1]);
    // The commands a person's voice session may run as the person, each with its reason.
    const forVoice = PEOPLE_ONLY.filter((command) => command.voiceSession === true);
    expect(forVoice.map((command) => command.name).sort()).toEqual(
      [
        // Ask's spoken answers record the person's question (phase 2 design §7.5).
        'knowledge.ask.record',
        // A Teach session the person let be recorded files its audio in the vault (§7.5).
        'knowledge.file.add',
        // ... and uploads that recording first (§7.5); no agent begins an upload (J3).
        'files.upload.begin',
        // VC1: a Command session files a spoken request as proposals; only the person confirms.
        'voice.command.propose',
      ].sort(),
    );
    for (const command of PEOPLE_ONLY.filter((c) => c.voiceSession !== true)) {
      const principal = {
        ...voice,
        permissions: [
          ...voice.permissions,
          ...needs(command).map((key) => ({ key, scope: 'all' as const })),
        ],
      };
      const error: unknown = await asPrincipal(principal, (context) =>
        runCommand(command, { context, audit, outbox }, PEOPLE_ONLY_INPUTS[command.name]),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ command: command.name, error }).toMatchObject({
        command: command.name,
        error: { code: 'forbidden', details: { reason: 'people_only' } },
      });
      expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
        command: command.name,
        stage: 'guard',
      });
    }
    expect(PEOPLE_ONLY.length).toBeGreaterThan(20);
  });
});

// --- G6: the refusal sweep for Phase 6 (docs/runs/phase6/g6-phase6-exit.md point 7, phase6 §4) ---

/** Cost, rate and sensitive document permissions, besides the restricted set above. */
const NEVER_AN_AGENTS: readonly PermissionKey[] = [
  'finance.cost.read',
  'procurement.rate.read',
  'documents.sensitive.read',
];

/**
 * Whether a principal holding `grants` passes `command`'s guard for some input: never for a
 * command for people only; its own permission at its scope (for a permission named by the input,
 * any one of its keys); every `alsoRequires` at its scope, none for people only. What an input may
 * add (`alsoRequiresByInput`) is left out, so the list is the widest the grants may reach.
 */
function passesGuard(command: AnyCommand, grants: readonly PermissionGrant[]): boolean {
  if (command.peopleOnly === true) return false;
  const own =
    typeof command.permission === 'string'
      ? hasGrant(grants, command.permission, command.minScope ?? 'own')
      : command.permission.keys.some((key) => hasGrant(grants, key, 'own'));
  if (!own) return false;
  return (command.alsoRequires ?? []).every(
    (r) => r.peopleOnly !== true && hasGrant(grants, r.permission, r.minScope),
  );
}

/** A refused or failed call's error, or undefined when the call passed. */
async function errorOf(
  principal: ReturnType<typeof principalFor>,
  command: AnyCommand,
  input: unknown,
): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ).then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('G6: every action type an agent may propose', () => {
  it('names a registered command, or is a shadow-only kind with none', () => {
    const byName = commands as Record<string, AnyCommand>;
    for (const type of Object.values(AGENT_ACTION_TYPES)) {
      if (type.command === undefined) {
        expect({ type: type.name, registered: Object.hasOwn(byName, type.name) }).toEqual({
          type: type.name,
          registered: false,
        });
      } else {
        expect({ type: type.name, command: byName[type.name] }).toEqual({
          type: type.name,
          command: type.command,
        });
      }
    }
  });

  it('needs no forbidden, cost, rate or sensitive document permission', () => {
    for (const type of Object.values(AGENT_ACTION_TYPES)) {
      const keys = [
        ...type.requirements.map((r) => r.permission),
        ...(type.command === undefined ? [] : needs(type.command)),
      ];
      const forbidden = keys.filter((k) => isRestricted(k) || NEVER_AN_AGENTS.includes(k));
      expect({ type: type.name, forbidden }).toEqual({ type: type.name, forbidden: [] });
    }
  });
});

/**
 * The Phase 6 action types, each with a valid input in company 1. Every agent that does not take
 * one, and the workers, are refused at the guard; the agent that takes it passes the guard (the
 * command may refuse it for its own reasons, here a record that does not exist, never as
 * forbidden). A type for people only (`documents.request.create`) is refused to every service
 * principal, its own agent too: a person approves it and it runs as them.
 */
const PHASE6_ACTION_INPUTS: Record<string, unknown> = {
  'sales.quote.create': {
    entityId: 1,
    opportunityId: newId(),
    scheme: 'none',
    lines: [{ itemId: newId(), qty: '1' }],
  },
  'projects.slot.propose': {
    entityId: 1,
    projectId: newId(),
    milestoneId: newId(),
    engineerId: newId(),
    crewId: null,
    startsAt: '2031-04-08T04:00:00.000Z',
    endsAt: '2031-04-08T06:00:00.000Z',
  },
  'projects.sla.alert': { entityId: 1, projectId: newId(), milestoneId: newId() },
  'documents.request.create': PEOPLE_ONLY_INPUTS['documents.request.create'],
};

describe('G6: the Phase 6 action types, refused to every agent that does not take them', () => {
  it('has a valid input for each Phase 6 action type that runs a command', () => {
    const phase6 = Object.values(AGENT_ACTION_TYPES)
      .filter((t) => t.command !== undefined)
      .filter((t) =>
        t.agents.some((a) => ['agent:sizing', 'agent:orchestrator', 'agent:chief'].includes(a)),
      )
      .map((t) => t.name)
      .sort();
    expect(phase6).toEqual(Object.keys(PHASE6_ACTION_INPUTS).sort());
    for (const [name, input] of Object.entries(PHASE6_ACTION_INPUTS)) {
      // Valid as a proposal and as the command's own input.
      const type = AGENT_ACTION_TYPES[name];
      expect({
        name,
        proposal: type?.input.safeParse(input).success,
        command: type?.command?.input.safeParse(input).success,
      }).toEqual({ name, proposal: true, command: true });
    }
  });

  for (const role of SERVICES) {
    it(`${role}: refused at the guard unless it takes the action type, and passed by it if it does`, async () => {
      for (const [name, input] of Object.entries(PHASE6_ACTION_INPUTS)) {
        const type = AGENT_ACTION_TYPES[name];
        if (type?.command === undefined) throw new Error(`${name} runs no command`);
        const takes = (type.agents as readonly string[]).includes(role);
        const error = await errorOf(principalFor(role, [1]), type.command, input);
        const stage = failureOf(error)?.stage;
        if (takes && !personOnly(type)) {
          // Refused past the guard for its own reasons (no such lead or project here), so
          // nothing is written.
          expect({ role, name, stage }).toEqual({ role, name, stage: 'handler' });
          expect({ role, name, code: (error as { code?: string } | undefined)?.code }).not.toEqual({
            role,
            name,
            code: 'forbidden',
          });
        } else {
          expect({ role, name, error }).toMatchObject({ role, name, error: { code: 'forbidden' } });
          expect({ role, name, stage }).toEqual({ role, name, stage: 'guard' });
          if (personOnly(type)) {
            expect({ role, name, error }).toMatchObject({
              role,
              name,
              error: { details: { reason: 'people_only' } },
            });
          }
        }
      }
    });
  }
});

/**
 * Each new agent's allow-list: the registered commands whose guard its grants pass, worked out
 * from the registry and the matrix (`passesGuard`), written out here. A new grant or a new command
 * that widens it fails until this list is changed in review.
 */
const PHASE6_ALLOW_LISTS: Record<'agent:sizing' | 'agent:orchestrator' | 'agent:chief', string[]> =
  {
    // Its run record, and a draft quote (a fresh one, or a requote of its own draft).
    'agent:sizing': ['agents.run.record', 'sales.quote.create', 'sales.quote.requote'],
    // Its run record, a proposed visit, a late step's alert, and a document upload's completion
    // for a purpose its `documents.write` covers (the purposes the command names by input).
    'agent:orchestrator': [
      'agents.run.record',
      'files.upload.complete',
      'projects.sla.alert',
      'projects.slot.propose',
    ],
    // Its run record and its own briefing.
    'agent:chief': ['agents.briefing.record', 'agents.run.record'],
  };

describe('G6: each new agent’s allow-list', () => {
  for (const [agent, expected] of Object.entries(PHASE6_ALLOW_LISTS)) {
    it(`${agent} passes the guard of exactly its listed commands`, () => {
      const grants = AGENT_MATRIX[agent as AgentRoleKey];
      const allowed = Object.values(commands as Record<string, AnyCommand>)
        .filter((command) => passesGuard(command, grants))
        .map((command) => command.name)
        .sort();
      expect(allowed).toEqual([...expected].sort());
    });
  }

  it('reads the guard as the runner does for a command of each kind', () => {
    const byName = commands as Record<string, AnyCommand>;
    const pick = (name: string): AnyCommand => {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      return command;
    };
    // People only: never, whatever the grants.
    expect(
      passesGuard(pick('agents.promotion.signoff'), [
        { key: 'agents.promotion.signoff', scope: 'all' },
      ]),
    ).toBe(false);
    // A scope too narrow for the command's own.
    expect(
      passesGuard(pick('projects.slot.propose'), [
        { key: 'projects.schedule.write', scope: 'own' },
      ]),
    ).toBe(false);
    expect(
      passesGuard(pick('projects.slot.propose'), [
        { key: 'projects.schedule.write', scope: 'entity' },
      ]),
    ).toBe(true);
  });
});

/**
 * The commands for people only that Phase 6 added (AU1, RP1a, AG2 and VC1; AG1, AG3 and RP1b
 * added none), each in the people-only block above with a valid input, and refused to every
 * agent and to the workers at the guard with the people rule.
 */
const PHASE6_PEOPLE_ONLY = [
  'agents.promotion.signoff',
  'agents.reversal.note',
  'reports.report.export',
  'projects.sla.dismiss',
  'voice.command.propose',
  'voice.command.confirm',
  'voice.command.discard',
] as const;

describe('G6: the Phase 6 commands for people only', () => {
  it('are each in the people-only block, with a valid input', () => {
    const names = PEOPLE_ONLY.map((c) => c.name);
    for (const name of PHASE6_PEOPLE_ONLY) {
      expect({ name, peopleOnly: names.includes(name) }).toEqual({ name, peopleOnly: true });
      expect({ name, input: Object.hasOwn(PEOPLE_ONLY_INPUTS, name) }).toEqual({
        name,
        input: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused each at the guard, even with every grant it needs`, async () => {
      for (const name of PHASE6_PEOPLE_ONLY) {
        const command = PEOPLE_ONLY.find((c) => c.name === name);
        if (command === undefined) throw new Error(`${name} is not for people only`);
        const base = principalFor(role, [1]);
        const principal = {
          ...base,
          permissions: [
            ...base.permissions,
            ...needs(command).map((key) => ({ key, scope: 'all' as const })),
          ],
        };
        const error = await errorOf(principal, command, PEOPLE_ONLY_INPUTS[name]);
        expect({ role, name, error }).toMatchObject({
          role,
          name,
          error: { code: 'forbidden', details: { reason: 'people_only' } },
        });
        expect({ role, name, stage: failureOf(error)?.stage }).toEqual({
          role,
          name,
          stage: 'guard',
        });
      }
    });
  }
});
// --- End of G6 -------------------------------------------------------------------------------------
