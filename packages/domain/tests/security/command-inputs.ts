// A valid input for each command the refusal sweeps run, shared by agent-refusals.test.ts and the
// phase sweeps (G4's packages/domain/tests/security/phase4-sweep.test.ts), so the refusal they
// expect comes from the guard and not from validation. Not a test file: vitest runs only
// `*.test.ts`.
import { newId } from '@shakti/contracts';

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
  'tally.connector.rotate': {
    connectorId: newId(),
    key: 'k'.repeat(43),
    seen: { keyHint: 'aaaa', nextKeyHint: null },
  },
  'tally.connector.retire_key': { connectorId: newId(), keyHint: 'aaaa', nextKeyHint: 'bbbb' },
  'tally.connector.revoke': { connectorId: newId() },
  // TC4: a connector release, an Executive's in person.
  'tally.release.publish': {
    version: '9.9.9',
    url: 'https://github.com/techaust/shakti_prime/releases/download/tally-connector-v9.9.9/shakti-tally-connector.exe',
    sha256: 'ab'.repeat(32),
    signature: Buffer.alloc(64, 7).toString('base64'),
  },
  // G5: Tally restored from a backup.
  'tally.company.read_again': {
    connectorId: newId(),
    entityId: 1,
    tallyCompany: 'Tally company',
    reason: 'Tally was restored',
  },
};

/**
 * U2's approval of a purchase order and its Download PDF: restricted (procurement.rate.read) and
 * for people only.
 */
const U2_APPROVE_INPUTS: Record<string, unknown> = {
  'procurement.po.approve': {
    purchaseOrderId: newId(),
    seenTotal: '1180.00',
    seenUpdatedAt: '2026-12-23T06:00:00.000Z',
  },
  'procurement.po.pdf.request': { purchaseOrderId: newId() },
};

/** FN4: the monthly stock valuation check, people's only and behind finance.cost.read. */
const FN4_INPUTS: Record<string, unknown> = {
  'finance.stock_valuation.record': {
    entityId: 1,
    month: '2026-01',
    shownValue: '0.00',
    tallyValue: '1000.00',
  },
  'finance.stock_valuation.revise': {
    entityId: 1,
    month: '2026-01',
    version: 1,
    tallyValue: '1000.00',
    reason: 'Tally figure retyped',
  },
};

/** A month's claims as a page would have shown them. */
const SHOWN_CLAIMS = { fingerprint: 'abcdefghijkl', claimCount: 1, total: '100.00' };

/** FN5: every step of an expense claim's approval, and the month's reimbursement and its file. */
const FN5_INPUTS: Record<string, unknown> = {
  'finance.expense.claim.manager_approve': { id: newId(), entityId: 1 },
  'finance.expense.claim.accounts_approve': { id: newId(), entityId: 1 },
  'finance.expense.claim.reject': {
    id: newId(),
    entityId: 1,
    step: 'submitted',
    reason: 'Refused claim',
  },
  'finance.expense.reimburse': { entityId: 1, month: '2026-01', shown: SHOWN_CLAIMS },
  'finance.expense.to_pay.export': { entityId: 1, month: '2026-01', shown: SHOWN_CLAIMS },
  'finance.expense.reimbursement.export': { id: newId(), entityId: 1 },
};

/** J2: a company's lenders (admin.entities.write), and a customer's loans (crm.account.write). */
const J2_LENDER_INPUTS: Record<string, unknown> = {
  'crm.lender.create': { entityId: 1, name: 'Refused lender' },
  'crm.lender.update': { entityId: 1, lenderId: newId(), isActive: false },
};
export const J2_LOAN_INPUTS: Record<string, unknown> = {
  'crm.loan.create': { entityId: 1, orderId: newId(), lenderId: newId(), amount: '1000.00' },
  'crm.loan.sanction': { entityId: 1, loanId: newId(), sanctionedAmount: '1000.00' },
  'crm.loan.disburse': { entityId: 1, loanId: newId() },
  'crm.loan.reject': {
    entityId: 1,
    loanId: newId(),
    reason: 'Refused',
    seen: { state: 'applied' },
  },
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

/** A pipeline and its stages saved at once: restricted (crm.config.write) and for people only. */
const PIPELINE_SAVE_INPUTS: Record<string, unknown> = {
  'crm.pipeline.save': {
    pipelineId: newId(),
    opened: { name: 'Refused pipeline', lockHours: 48, firstContactSlaMinutes: null, stages: [] },
    name: 'Refused pipeline',
    lockHours: 24,
    firstContactSlaMinutes: null,
    stages: [{ removed: false, id: null, name: 'Refused stage', requiredFields: [] }],
  },
};

export const RESTRICTED_INPUTS: Record<string, unknown> = {
  // RP1a: the stock valuation's download names `finance.cost.read`.
  'reports.report.export': {
    report: 'stock_valuation',
    entityId: 1,
    filters: { asOf: '2031-01-31' },
  },
  ...TC2_CONNECTOR_INPUTS,
  ...U2_APPROVE_INPUTS,
  // A customer's price tier decides every price they are quoted (PRICE-1).
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null, seen: { tierId: null } },
  // The human controls of the agents (SECURITY §3.3): no agent decides on its own suggestions,
  // changes its autonomy or stops agents.
  'agents.config.set': {
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    entityId: 1,
    autonomy: 'needs_approval',
    seen: { autonomy: null, dailySpendCapPaise: null },
  },
  'agents.settings.save': {
    agent: 'agent:copilot',
    entityId: 1,
    seen: { dailySpendCapPaise: null, autonomies: [] },
    autonomies: [{ actionType: 'crm.task.create', autonomy: 'needs_approval' }],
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
  'voice.stop.set': { stopped: true },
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
  'admin.team.create': { entityId: 1, name: 'Refused team' },
  'admin.team.rename': { teamId: newId(), name: 'Refused team' },
  'admin.team.archive': { teamId: newId() },
  'admin.user.suspend': { userId: newId() },
  'admin.user.two_factor.reset': { userId: newId() },
  'crm.commission_rule.set': {
    partnerId: null,
    basis: 'fixed',
    amount: '500.00',
    effectiveFrom: '2031-04-01',
    seen: { openRule: null },
  },
  'crm.disposition.set': {
    entityId: 1,
    segment: null,
    opened: [],
    dispositions: [{ key: 1, label: 'Interested', nextAction: 'callback' }],
  },
  ...PIPELINE_SAVE_INPUTS,
  'crm.pipeline.update': { pipelineId: newId(), lockHours: 24 },
  'crm.referral_partner.create': {
    entityId: 1,
    name: 'Refused partner',
    phone: '9800000000',
    code: 'AGENT124',
  },
  'crm.referral_partner.set': {
    accountId: newId(),
    opened: null,
    code: 'AGENT123',
    isActive: true,
  },
  'crm.score_rule.set': { entityId: 1, segment: null, opened: [], rules: [] },
  'crm.stage.archive': { stageId: newId() },
  'crm.stage.create': { pipelineId: newId(), name: 'Refused stage' },
  'crm.stage.reorder': { pipelineId: newId(), stageIds: [newId()] },
  'crm.stage.update': { stageId: newId(), name: 'Refused stage' },
  'catalogue.item.archive': { itemId: newId() },
  'catalogue.item.restore': { itemId: newId() },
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
    seen: { sku: 'REFUSED-KIT', name: 'Refused kit', components: [] },
  },
  'catalogue.pump_curve.set': {
    itemId: newId(),
    seen: { curve: [] },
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
  'org.channel.restore': { entityId: 1, channelId: newId() },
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
  'pricing.list.approve': { priceListId: newId(), seen: { notPriced: 0, setByOthers: [] } },
  'pricing.list.archive': { priceListId: newId(), seen: { state: 'draft' } },
  'pricing.list.create': { tierCode: 'retail', effectiveFrom: '2031-04-01' },
  'pricing.price.set': {
    priceListId: newId(),
    itemId: newId(),
    price: '1500.00',
    reason: 'Refused price edit',
    seen: { state: 'draft', price: null },
  },
  'tax.composite.set': {
    segment: 'residential_rooftop',
    goodsSharePct: '70.00',
    servicesSharePct: '30.00',
    goodsRatePct: '5.00',
    servicesRatePct: '18.00',
    effectiveFrom: '2031-04-01',
  },
  'tax.composite.take_back': { compositeRuleId: newId(), reason: 'Refused removal' },
  'tax.rate.set': { hsn: '8413', ratePct: '18.00', effectiveFrom: '2031-04-01' },
  'tax.rate.take_back': { taxRateId: newId(), reason: 'Refused removal' },
  // Dealer credit decides which orders are held (SAL-07): Accounts enter it, the Executive
  // releases a hold; no agent does either.
  'sales.credit.release': {
    entityId: 1,
    orderId: newId(),
    reason: 'Refused release',
    seen: { owesWithOrder: '1000.00', limit: null, creditDays: null, oldestInvoiceNo: null },
  },
  'sales.dealer_terms.set': {
    entityId: 1,
    accountId: newId(),
    creditLimit: '100000.00',
    creditDays: 30,
    seen: { creditLimit: null, creditDays: null },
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
    seen: { type: 'faq', audience: 'staff', title: 'Refused', text: 'Refused edit' },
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
  'knowledge.playbook.approve': {
    entityId: 1,
    directiveId: newId(),
    seen: { type: 'policy', audience: 'staff', title: 'Refused', text: 'Refused approve' },
  },
  'knowledge.playbook.retire': {
    entityId: 1,
    directiveId: newId(),
    reason: 'Refused retire',
    seen: {
      type: 'policy',
      audience: 'staff',
      title: 'Refused',
      text: 'Refused retire',
      state: 'approved',
    },
  },
  'knowledge.playbook.resolve_conflict': {
    entityId: 1,
    checkId: newId(),
    resolution: 'not_a_conflict',
    note: 'Refused note',
    seen: {
      type: 'policy',
      audience: 'staff',
      title: 'Refused',
      text: 'Refused draft',
      otherType: 'policy',
      otherAudience: 'staff',
      otherTitle: 'Refused other',
      otherText: 'Refused other text',
      otherState: 'approved',
    },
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
  'privacy.request.erase': {
    entityId: 1,
    requestId: newId(),
    confirm: true,
    seen: { version: 'a'.repeat(32), choices: [] },
  },
  'privacy.request.item.choose': {
    entityId: 1,
    requestId: newId(),
    kind: 'note',
    recordIds: [newId()],
    choice: 'keep',
  },
  'privacy.request.copy_chat.choose': {
    entityId: 1,
    requestId: newId(),
    threadId: newId(),
    choice: 'theirs',
    seen: { at: '2026-11-30T05:00:00.000Z' },
  },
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
    seen: { name: null, email: null, phone: null },
  },
  // J6: a project's cost lines (finance.cost.read).
  ...J6_COST_INPUTS,
  // FN4: the monthly stock valuation check is Accounts', behind finance.cost.read.
  ...FN4_INPUTS,
  // FN5: Accounts' step of an expense claim needs finance.expense.verify (FIN-07).
  'finance.expense.claim.accounts_approve': FN5_INPUTS['finance.expense.claim.accounts_approve'],
};

/** J5: a crew's lead, who must be among its members. */
const J5_PERSON = newId();

/** J5: what a page showed of a visit that is moved or cancelled. */
const J5_VISIT_AS_READ = {
  startsAt: '2097-03-10T04:30:00.000Z',
  endsAt: '2097-03-10T05:30:00.000Z',
  engineerId: J5_PERSON,
  crewId: null,
  state: 'proposed',
};

/** A valid input for each command for people only, so the refusal comes from the guard. */
export const PEOPLE_ONLY_INPUTS: Record<string, unknown> = {
  // A second person of a customer is added by the person who spoke with them.
  'crm.contact.add': {
    entityId: 1,
    accountId: newId(),
    name: 'Refused second person',
    role: 'family',
    phone: '9800000000',
  },
  ...PIPELINE_SAVE_INPUTS,
  // vs-buying: an import is thrown away by a person, as one is started by a person.
  'imports.job.discard': { entityId: 1, jobId: newId() },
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
  'inventory.count.post': { countId: newId(), seenChanges: 0, note: 'Refused count' },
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
  'admin.flag.set': RESTRICTED_INPUTS['admin.flag.set'],
  'admin.team.archive': RESTRICTED_INPUTS['admin.team.archive'],
  'admin.team.create': RESTRICTED_INPUTS['admin.team.create'],
  'admin.team.rename': RESTRICTED_INPUTS['admin.team.rename'],
  'admin.user.invite': RESTRICTED_INPUTS['admin.user.invite'],
  'admin.user.role.set': RESTRICTED_INPUTS['admin.user.role.set'],
  'admin.user.reactivate': RESTRICTED_INPUTS['admin.user.reactivate'],
  'admin.user.suspend': RESTRICTED_INPUTS['admin.user.suspend'],
  'admin.user.two_factor.reset': RESTRICTED_INPUTS['admin.user.two_factor.reset'],
  'voice.stop.set': RESTRICTED_INPUTS['voice.stop.set'],
  'field.device.revoke': { id: newId() },
  // SR1 hardening: a person's own sign-ins
  'profile.session.end': { sessionId: newId() },
  'profile.phone.sign_out': { id: newId() },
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
    seen: { reason: 'Customer sent it back', lines: [] },
  },
  'inventory.return.receive': {
    entityId: 1,
    returnId: newId(),
    answers: [{ lineId: newId(), answer: 'again' }],
    seen: { lines: [] },
  },
  'inventory.return.answer': {
    entityId: 1,
    returnId: newId(),
    lineId: newId(),
    answer: 'credited',
    seen: { answer: 'again' },
  },
  'inventory.return.dispose': {
    entityId: 1,
    returnId: newId(),
    lineId: newId(),
    decision: 'scrapped',
    qty: '1',
    note: 'Refused write-off',
  },
  'inventory.return.send': { entityId: 1, returnId: newId(), seen: { lines: [] } },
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
  'inventory.surplus.unhold': { entityId: 1, dispatchId: newId(), seen: { qty: '0.000' } },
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
      'agents.settings.save',
      // AU1
      'agents.promotion.signoff',
    ].map((name) => [name, RESTRICTED_INPUTS[name]]),
  ),
  // AU1: a person's undo of what an agent did on its own, noted inside that person's command.
  'agents.reversal.note': {
    entityId: 1,
    actionType: 'crm.lead.qualification.set',
    resultId: newId(),
  },
  // The Caller Co-pilot's brief on demand: a person asks for it, never an agent (A2).
  'agents.brief.request': { entityId: 1, opportunityId: newId() },
  // A person's retry of a call's failed transcript, never an agent's.
  'calls.transcript.retry': { entityId: 1, providerCallId: newId() },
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
  'notifications.notice.read_all': { seenNotices: { ids: [newId()], more: true } },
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
  'catalogue.item.restore': { itemId: newId() },
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null, seen: { tierId: null } },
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
  // no agent holds calls.dial or calls.recording.listen, and only people may use them. A chat's
  // voice note is heard by whoever reads the chat, and only people too (docs/07-security.md §8).
  'calls.call.dial': { entityId: 1, opportunityId: newId(), seen: { phoneLast4: '0191' } },
  'calls.recording.play': { entityId: 1, providerCallId: newId() },
  'messaging.voice_note.play': { entityId: 1, messageId: newId() },
  'crm.caller_profile.set_dial_phone': { entityId: 1, phone: '+919800000000' },
  // The Knowledge Vault's files are added, read again and archived by people (docs/03-roadmap-appendix/phase1.md §8.4).
  'knowledge.file.add': {
    entityId: 1,
    fileId: newId(),
    title: 'Refused vault file',
    sensitivity: 'staff_ai_ok',
  },
  'knowledge.file.reindex': { entityId: 1, knowledgeFileId: newId() },
  'knowledge.file.view': { knowledgeFileId: newId() },
  'knowledge.file.archive': { entityId: 1, knowledgeFileId: newId() },
  // A recording's transcript is corrected by a person (K3).
  'knowledge.transcript.correct': {
    entityId: 1,
    knowledgeFileId: newId(),
    transcript: 'Refused correction',
    seen: { transcriptCorrectedAt: null },
  },
  // Orders, acceptance and dealer credit (docs/03-roadmap-appendix/phase1.md §8.3): a person's decisions.
  'sales.quote.accept': { entityId: 1, quoteId: newId(), signedFileId: newId() },
  'sales.order.create': {
    entityId: 1,
    accountId: newId(),
    lines: [{ itemId: newId(), qty: '1' }],
    seen: { grandTotal: '1000.00' },
  },
  'sales.order.confirm': { entityId: 1, orderId: newId() },
  'sales.order.cancel': {
    entityId: 1,
    orderId: newId(),
    reason: 'Refused cancel',
    seen: { state: 'draft' },
  },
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
    ].map((name) => [name, RESTRICTED_INPUTS[name]]),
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
    ].map((name) => [name, RESTRICTED_INPUTS[name]]),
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
  'tally.snapshot.confirm': {
    entityId: 1,
    snapshotId: newId(),
    shown: { recordsMarked: 1, paymentsUndone: 0, mark: 'm'.repeat(43) },
  },
  'tax.composite.take_back': { compositeRuleId: newId(), reason: 'Refused removal' },
  'tax.rate.take_back': { taxRateId: newId(), reason: 'Refused removal' },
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
    mode: 'change',
    flow: 'standard',
    stepKey: 'survey',
    requirementKey: 'electricity_bill',
    opened: { mandatory: true, acceptedKinds: ['electricity_bill'], active: true },
    mandatory: true,
    acceptedKinds: ['electricity_bill'],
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
    seen: { received: [] },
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
    seen: {
      userId: null,
      name: 'Staff member',
      phone: null,
      managerId: null,
      shiftId: null,
      office: null,
      joinedOn: '2030-01-01',
    },
  },
  'hr.employee.deactivate': { id: newId(), leftOn: '2031-01-01' },
  'hr.employee.leaving.cancel': { id: newId() },
  'hr.employee.reinstate': { id: newId(), backFrom: '2026-01-02', reason: 'Refused return' },
  'hr.shift.set': {
    entityId: 1,
    name: 'Day',
    startTime: '09:30',
    endTime: '18:00',
    lunchMinutes: 30,
    graceMinutes: 10,
    weeklyOffDays: [7],
  },
  'hr.holiday.set': {
    entityId: 1,
    date: '2031-01-26',
    name: 'Republic Day',
    expectedUpdatedAt: null,
  },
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
  'hr.leave.withdraw': {
    id: newId(),
    lastDayKept: null,
    seenToDate: '2031-03-03',
    reason: 'Plans changed',
  },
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
  'finance.milestone.let_go': {
    entityId: 1,
    milestoneId: newId(),
    reason: 'An old customer who pays',
    seen: { state: 'due', amount: '10.00', paidAmount: '0.00' },
  },
  // TC3 reconciliation
  'finance.recon.link': {
    entityId: 1,
    voucherId: newId(),
    refType: 'sales_order',
    refId: newId(),
    shown: { version: 1, amount: '1000.00', owed: '1000.00' },
  },
  'finance.recon.unlink': { entityId: 1, voucherId: newId(), linkId: newId() },
  // fu-goods-and-money: money to give back is people's to settle or to take to another order.
  'finance.recon.link_rest': {
    entityId: 1,
    voucherId: newId(),
    linkId: newId(),
    orderId: newId(),
    seen: { left: '100.00', owed: '1000.00' },
  },
  'finance.order.money.settle': {
    entityId: 1,
    orderId: newId(),
    amount: '100.00',
    note: 'Sent back to the bank account',
    seen: { owed: '100.00' },
  },
  'finance.order.money.unsettle': {
    entityId: 1,
    settlementId: newId(),
    note: 'Recorded by mistake',
  },
  'finance.order.never_invoiced': {
    entityId: 1,
    creditedId: newId(),
    note: 'Came back before the invoice',
    seen: { amount: '100.00' },
  },
  // FN3: the ageing view's audited download.
  'finance.ageing.export': { entityId: 1, kind: 'all' },
  // H4: a stock report's audited download.
  'inventory.report.export': { report: 'backorders', entityId: 1, filters: {} },
  // RP1a: a report's audited download.
  'reports.report.export': { report: 'funnel', entityId: 1, filters: {} },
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
  'projects.project.assign': {
    entityId: 1,
    projectId: newId(),
    ownerId: null,
    assigneeIds: [],
    seen: { owner: null, people: [] },
  },
  'projects.template.publish': {
    entityId: 1,
    segment: 'farmer_pumps',
    openedVersion: 0,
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
    openedVersion: 0,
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
    expectedVersion: null,
  },
  'hr.incentive.rule.archive': {
    entityId: 1,
    roleKey: 'tele_caller_lc',
    metric: 'orders',
    effectiveFrom: '2099-01',
    expectedVersion: 1,
  },
  'hr.incentive.rule.resume': {
    entityId: 1,
    roleKey: 'tele_caller_lc',
    metric: 'orders',
    expectedVersion: 1,
  },
  'hr.incentive.confirm_month': {
    entityId: 1,
    month: '2026-01',
    seen: { people: 0, amount: '0.00' },
  },
  'hr.incentive.cancel': { entityId: 1, accrualId: newId(), reason: 'Settled by credit note' },
  // HR4: the monthly sheet for the CA is made, recorded and downloaded by people alone.
  'hr.salary_sheet.issue': {
    entityId: 1,
    month: '2026-01',
    seenVersion: 0,
    seen: { figures: 'x'.repeat(43) },
  },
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
    seen: J5_VISIT_AS_READ,
  },
  'projects.slot.cancel': {
    entityId: 1,
    slotId: newId(),
    reason: 'customer away',
    seen: J5_VISIT_AS_READ,
  },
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
  'help.guide.request': { entityId: 1, edition: 'a'.repeat(64), bucket: 'local' },
  // DP1: every privacy command but the worker's export record is a person's (the Executive's).
  ...Object.fromEntries(
    [
      'privacy.request.log',
      'privacy.request.start',
      'privacy.request.answer',
      'privacy.request.refuse',
      'privacy.request.export',
      'privacy.request.erase',
      'privacy.request.item.choose',
      'privacy.request.copy_chat.choose',
      'privacy.incident.record',
      'privacy.incident.notify',
      'privacy.incident.note',
      'privacy.incident.close',
      'privacy.contact.set',
    ].map((name) => [name, RESTRICTED_INPUTS[name]]),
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
    seen: {
      portalApplicationNo: null,
      consumerNo: null,
      discom: null,
      sanctionedLoadKw: null,
      loadEnhancementRequired: false,
      registeredOn: null,
      feasibilityApprovedOn: null,
      netMeterInstalledOn: null,
      inspectedOn: null,
    },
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
  'projects.subsidy.gate.approve': {
    entityId: 1,
    gateId: newId(),
    seen: { submittedAt: null },
  },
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
    seen: { visits: [] },
  }, // AG2: a late step's alert is marked Not needed by a person, never by the agent that raised it.
  'projects.sla.dismiss': { entityId: 1, alertId: newId(), reason: 'in_hand' },
};

/** The platform's own work (platform-only permissions), which no agent may run. */
export const PLATFORM_INPUTS: Record<string, unknown> = {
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
  'calls.summary.hold': {
    entityId: 1,
    providerCallId: newId(),
    claimId: newId(),
    hold: true,
  },
  'calls.transcript.record_failure': {
    entityId: 1,
    providerCallId: newId(),
    failure: 'unreadable',
  },
  'messaging.voice_note.delete': { entityId: 1, fileId: newId() },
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
  'inventory.challan.pdf.attach': {
    entityId: 1,
    challanId: newId(),
    fileId: newId(),
    version: 1,
  },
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
  // Approved leave written on the visit schedule, the platform's alone.
  'projects.unavailability.record_leave': { entityId: 1, leaveRequestId: newId() },
  'projects.unavailability.record_person_leave': { entityId: 1, employeeId: newId() },
  'projects.unavailability.settle_leave': { entityId: 1 },
  // J9: the visit reminders the day before, the platform's alone.
  'projects.visit.remind': { entityId: 1 },
  // AU1: the nightly demotion check, the platform's alone.
  'agents.autonomy.demote_check': { entityId: 1 },
  // The sign-ins of people who left, the platform's alone.
  'hr.sign_in.close_left': { entityId: 1 },
  // HR3: a month's close and the incentive ledger's moves on their events, the platform's alone.
  'hr.incentive.close': { entityId: 1, month: '2026-01' },
  'hr.incentive.release': { entityId: 1, orderId: newId(), eventId: newId() },
  'hr.incentive.withdraw': { entityId: 1, orderId: newId(), eventId: newId() },
  'hr.incentive.cancel_order': { entityId: 1, orderId: newId(), eventId: newId() },
  'hr.incentive.copy_partner': { entityId: 1, commissionAccrualId: newId(), eventId: newId() },
};

/** J9: the Concierge's visit tool (`projects.visit.propose`, its alone). */
export const VISIT_TOOL_INPUTS: Record<string, unknown> = {
  'projects.visit.offer': { entityId: 1, threadId: newId(), projectId: newId() },
  'projects.visit.propose': { entityId: 1, threadId: newId(), offerId: newId() },
  // The review's finding 1: the offer bound to the reply that carries it.
  'projects.visit.bind': { entityId: 1, threadId: newId(), batchId: newId(), actionId: newId() },
};
