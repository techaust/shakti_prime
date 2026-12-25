import { z } from 'zod';
import { ItemCategorySchema, MoneySchema } from '../catalogue/enums';
import { DuplicateKindSchema, DuplicateReasonSchema } from '../crm/duplicates';
import { OpportunityLostReasonSchema, OpportunityNurtureReasonSchema } from '../crm/enums';
import { SizingKindSchema, SizingReasonSchema } from '../crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import { FilePurposeSchema } from '../api/files';
import { PdfDocumentTypeSchema } from '../api/print-documents';
import { ImportKindSchema } from '../imports/enums';
import { KNOWLEDGE_PDF_MAX_PAGES, KnowledgeSensitivitySchema } from '../knowledge';
import { PlaybookDirectiveStateSchema } from '../playbook';
import { MessageRequested } from '../api/messaging';
import { INBOUND_MATCH_LIMIT } from '../commands/calls/inbound';
import { PROVIDER_CALL_ENDS } from '../commands/calls/provider-calls';
import { StockReasonSchema } from '../inventory/enums';
import { StockQtySchema } from '../inventory/stock';
import { WarrantySettlementSchema } from '../inventory/warranty';
import { PaymentPlanFailureSchema } from '../finance/milestones';
import { CalendarDateSchema } from '../tax/engine';
import { HelpScreenSchema } from '../help';
import { DocumentRequirementKeySchema } from '../documents/index';
import { LABEL_SHEET_MAX, LabelSizeSchema, PrintableLabelKindSchema } from '../inventory/labels';
// J4 PM Surya Ghar and subsidy gates
import { SubsidyGateKeySchema, SubsidyStageSchema } from '../projects/subsidy';
import { VisitCancelledPayload, VisitPeopleChangedPayload } from '../projects/visits';

/**
 * The event catalogue (docs/03-roadmap-appendix/backend-weeks-3-5.md §4.3). Names are
 * `<aggregate>.<verb_past>`; every stored payload carries `v`, the version of its shape.
 *
 * Payloads leave the database for the queue, so they carry ids, codes, counts and times only:
 * never a name, phone, email or free text. A consumer reads anything else from the aggregate itself.
 *
 * `subscribed` says whether any worker listens to the type yet. The publisher marks an event
 * nobody listens to as delivered without sending it, because a message to a queue group with no
 * endpoint fails; the first worker for a type switches it on.
 */
export const EVENT_VERSION = 1;

const Code = z.string().trim().min(1).max(40);

/**
 * One type: what it means (one line, for `docs/data/events.md`), the commands that emit it
 * (checked against the command sources by `event-emitters.test.ts` in `packages/domain`), whether
 * a worker listens, and its payload.
 */
interface CatalogueEntrySpec {
  meaning: string;
  emittedBy: readonly string[];
  subscribed: boolean;
  /**
   * A payload flag that, when true, marks an event no worker of the type acts on (an import's
   * leads, which Triage leaves alone): it is written as delivered and never sent, so a large
   * import neither waits in the outbox ahead of every later event nor costs a queue message each.
   */
  undeliveredWhen?: string;
  payload: z.core.$ZodType;
}

const eventCatalogue = {
  'org.entity.updated': {
    meaning:
      "A company's brand name, UPI id, GSTIN, state, registered address, phone, email, website or bank account changed; `fields` names which.",
    emittedBy: ['org.entity.update'],
    subscribed: false,
    payload: z
      .object({
        fields: z
          .array(
            z.enum([
              'brandName',
              'upiId',
              'gstin',
              'stateCode',
              'addressLine1',
              'addressLine2',
              'city',
              'pin',
              'phone',
              'email',
              'website',
              'bankDetails',
            ]),
          )
          .min(1),
      })
      .strict(),
  },
  'crm.lead.created': {
    meaning:
      'A lead was recorded: an opportunity at the first open stage of its pipeline, for a new or an existing customer.',
    emittedBy: [
      'crm.enquiry.take',
      'crm.lead.create',
      'crm.lead.ingest',
      'imports.job.commit_batch',
    ],
    subscribed: true,
    undeliveredWhen: 'imported',
    payload: z
      .object({
        pipelineKey: Code,
        sourceCode: Code.nullable(),
        existingAccount: z.boolean(),
        /** A row of an import batch: history brought in, not new intake, so no agent triages it. */
        imported: z.literal(true).optional(),
      })
      .strict(),
  },
  'crm.lead.attached': {
    meaning:
      "A repeat enquiry for the same segment was added to the customer's open lead, which had activity in the last 30 days, or to its lead in nurture, instead of a new lead (CRM-03). Never for a row of an import batch: the batch is listed because it runs `crm.lead.create` for its rows, which then neither attaches nor looks for duplicates.",
    emittedBy: [
      'crm.enquiry.take',
      'crm.lead.create',
      'crm.lead.ingest',
      'imports.job.commit_batch',
    ],
    // p2-fixes: the notify worker tells the lead's owner an enquiry joined their nurtured lead.
    subscribed: true,
    payload: z
      .object({
        pipelineKey: Code,
        sourceCode: Code.nullable(),
        /** The lead was in nurture when the enquiry joined it (absent on events before this). */
        nurtured: z.boolean().optional(),
        /** Who added the enquiry: a person, or the platform for an integration's lead. */
        attachedBy: IdSchema.optional(),
      })
      .strict(),
  },
  'crm.duplicate.found': {
    meaning:
      'Two customers, or two leads of one company, were put forward as possibly the same, with the reason and how sure the match is (CRM-03). Never for a row of an import batch, which the nightly search covers: the batch is listed because it runs `crm.lead.create` for its rows, which then looks for no duplicates.',
    emittedBy: [
      'crm.duplicate.scan',
      'crm.duplicate.suggest',
      'crm.enquiry.take',
      'crm.lead.create',
      'imports.job.commit_batch',
    ],
    // The notify worker tells the owners of the leads (docs/03-roadmap-appendix/phase1.md §8.1).
    subscribed: true,
    payload: z
      .object({
        kind: DuplicateKindSchema,
        reason: DuplicateReasonSchema,
        confidence: z.number().int().min(1).max(100),
      })
      .strict(),
  },
  'crm.opportunity.stage_moved': {
    meaning:
      'An open lead moved to another stage of its pipeline; `handover` is true when the stage is `qualified`.',
    emittedBy: ['calls.call.log', 'crm.opportunity.stage.move'],
    // The handover worker gives a qualified lead to a Lead Converter (docs/03-roadmap-appendix/phase1.md §8.2).
    subscribed: true,
    payload: z
      .object({
        fromStageId: IdSchema,
        toStageId: IdSchema,
        toStageKey: Code,
        /** The target stage is `qualified`: the handover worker assigns a Lead Converter. */
        handover: z.boolean(),
      })
      .strict(),
  },
  'crm.opportunity.assigned': {
    meaning:
      'A lead was given to an owner and team, locked to them for `lockHours`; `assignedById` is who gave it, so the notify worker tells the new owner unless they took it themselves.',
    emittedBy: ['crm.lead.reassign_all', 'crm.opportunity.assign', 'crm.opportunity.hand_over'],
    // The notify worker tells the new owner (docs/03-roadmap-appendix/phase1.md §8.1), and the
    // Caller Co-pilot writes the lead's brief (docs/03-roadmap-appendix/phase2.md §7.3).
    subscribed: true,
    payload: z
      .object({
        ownerId: IdSchema,
        teamId: IdSchema.nullable(),
        lockHours: z.number().int().min(1).max(720),
        assignedById: IdSchema,
      })
      .strict(),
  },
  'crm.enquiry.routed': {
    meaning:
      'An enquiry for a customer a colleague looks after in the company was passed to that colleague as routed work in their Agent Inbox (PRD RPT-04), or a lead from an integration went to the Sales Team Lead as routed work with no caller present; the notify worker tells them.',
    emittedBy: ['crm.enquiry.route', 'crm.enquiry.take', 'crm.lead.ingest'],
    subscribed: true,
    payload: z.object({ assigneeId: IdSchema, accountId: IdSchema }).strict(),
  },
  'crm.opportunity.nurtured': {
    meaning: 'An open lead was parked in nurture with a reason code.',
    emittedBy: ['calls.call.log', 'crm.opportunity.nurture'],
    subscribed: false,
    payload: z.object({ reasonCode: OpportunityNurtureReasonSchema }).strict(),
  },
  'crm.opportunity.reopened': {
    meaning:
      "A nurtured or lost lead was opened again at its pipeline's first open stage: by a person, by a call on a nurtured lead that ends in a callback or a qualified outcome (`calls.call.log` runs `crm.opportunity.reopen`), or because a repeat enquiry joined a lead in nurture (CRM-03), which `crm.lead.create` does by running `crm.opportunity.reopen`. An import batch is listed because it runs `crm.lead.create` for its rows, but a row never joins a lead.",
    emittedBy: [
      'calls.call.log',
      'crm.enquiry.take',
      'crm.lead.create',
      'crm.opportunity.reopen',
      'imports.job.commit_batch',
    ],
    subscribed: false,
    payload: z.object({ fromState: z.enum(['nurture', 'lost']), stageId: IdSchema }).strict(),
  },
  'crm.opportunity.won': {
    meaning: 'An open lead was closed as won.',
    emittedBy: ['crm.opportunity.win'],
    subscribed: false,
    payload: z.object({ stageId: IdSchema }).strict(),
  },
  'crm.opportunity.lost': {
    meaning: 'An open or nurtured lead was closed as lost with a reason code.',
    emittedBy: ['calls.call.log', 'crm.opportunity.lose'],
    subscribed: false,
    payload: z
      .object({ fromState: z.enum(['open', 'nurture']), reasonCode: OpportunityLostReasonSchema })
      .strict(),
  },
  'crm.sizing.recorded': {
    meaning:
      'A person recorded a pump or rooftop sizing of a lead, worked out on the server, with whether it is within the engineering limits and the reason codes when it is not.',
    emittedBy: ['crm.sizing.record'],
    // AG1: the Sizing & Quote agent proposes a quote from the sizing.
    subscribed: true,
    payload: z
      .object({
        opportunityId: IdSchema,
        kind: SizingKindSchema,
        inBounds: z.boolean(),
        reasons: z.array(SizingReasonSchema),
      })
      .strict(),
  },
  'pricing.price.changed': {
    meaning:
      'The price of an item or kit on a price list was set; the database also appends it to `price_change_log`.',
    emittedBy: ['pricing.price.set'],
    subscribed: false,
    payload: z
      .object({
        priceListId: IdSchema,
        itemId: IdSchema.nullable(),
        kitId: IdSchema.nullable(),
        oldPrice: MoneySchema.nullable(),
        newPrice: MoneySchema,
      })
      .strict(),
  },
  'pricing.list.created': {
    meaning:
      'A draft price list of a tier was made, holding a copy of the prices in force before it starts.',
    emittedBy: ['pricing.list.create'],
    subscribed: false,
    payload: z
      .object({
        tierCode: Code,
        copiedFromId: IdSchema.nullable(),
        prices: z.number().int().min(0),
      })
      .strict(),
  },
  'pricing.list.approved': {
    meaning:
      "A draft price list became its tier's list from its start date; `closedListIds` are the approved lists it ends.",
    emittedBy: ['pricing.list.approve'],
    subscribed: false,
    payload: z.object({ tierCode: Code, closedListIds: z.array(IdSchema) }).strict(),
  },
  'pricing.list.archived': {
    meaning:
      'A draft or scheduled price list was withdrawn; `reopenedListId` is the list that takes back its end date.',
    emittedBy: ['pricing.list.archive'],
    subscribed: false,
    payload: z.object({ tierCode: Code, reopenedListId: IdSchema.nullable() }).strict(),
  },
  'catalogue.item.created': {
    meaning: 'An item was added to the catalogue.',
    // An items file adds its new items through `catalogue.item.create` (C5).
    emittedBy: ['catalogue.item.create', 'imports.job.commit_batch'],
    subscribed: false,
    payload: z.object({ category: ItemCategorySchema }).strict(),
  },
  'catalogue.item.updated': {
    meaning: "An item's details or specifications changed.",
    emittedBy: ['catalogue.item.update', 'imports.job.commit_batch'],
    subscribed: false,
    payload: z.object({ category: ItemCategorySchema }).strict(),
  },
  'catalogue.item.archived': {
    meaning: 'An item was withdrawn from sale.',
    emittedBy: ['catalogue.item.archive'],
    subscribed: false,
    payload: z.object({ category: ItemCategorySchema }).strict(),
  },
  // H1 stock ledger
  'inventory.stock.moved': {
    meaning:
      'Stock moved in a company: up to 200 movements of the batch with their items, bins, quantities and reasons (never a cost), and how many it held.',
    emittedBy: [
      'inventory.stock.transfer',
      'inventory.stock.adjust',
      'inventory.stock.reverse',
      'imports.job.commit_batch',
      // H3 stock counts
      'inventory.count.post',
      // R3 warranty claims
      'inventory.warranty.replace',
      'inventory.warranty.rma_raise',
      // U2 goods receipts.
      'procurement.grn.post',
      'procurement.grn.reverse',
      // D2: a pick, a departure, a transfer's arrival and a cancellation's put-back.
      'inventory.dispatch.pick',
      'inventory.dispatch.depart',
      'inventory.dispatch.deliver',
      'inventory.dispatch.cancel',
      // R2: a return received, decided or sent; leftovers logged or written off.
      'inventory.return.receive',
      'inventory.return.dispose',
      'inventory.return.send',
      'inventory.surplus.log',
      'inventory.surplus.scrap',
    ],
    // H2: the backorder fill as stock arrives; U2: the reorder check after an issue or a loss.
    subscribed: true,
    payload: z
      .object({
        count: z.number().int().min(1),
        movements: z
          .array(
            z
              .object({
                movementId: IdSchema,
                itemId: IdSchema,
                fromBinId: IdSchema.nullable(),
                toBinId: IdSchema.nullable(),
                qty: StockQtySchema,
                reason: StockReasonSchema,
              })
              .strict(),
          )
          .min(1)
          .max(200),
      })
      .strict(),
  },
  // HR1 people and leave: approved leave becomes the person's time away on J5's schedule
  // (docs/03-roadmap-appendix/phase5.md §6.4).
  'hr.leave.approved': {
    meaning:
      "A person's leave was approved: the request, the person on the staff and the first and last day, both included.",
    emittedBy: ['hr.leave.approve'],
    subscribed: true,
    payload: z
      .object({
        leaveRequestId: IdSchema,
        employeeId: IdSchema,
        fromDate: CalendarDateSchema,
        toDate: CalendarDateSchema,
      })
      .strict(),
  },
  // HR cancelled approved leave, whole or after a last day kept: the schedule follows it.
  'hr.leave.changed': {
    meaning:
      'HR cancelled approved leave, all of it or its last days: the request and the person on the staff.',
    emittedBy: ['hr.leave.withdraw'],
    subscribed: true,
    payload: z.object({ leaveRequestId: IdSchema, employeeId: IdSchema }).strict(),
  },
  // A sign-in linked late, corrected or taken away: the person's leave moves on the schedule.
  'hr.employee.sign_in_changed': {
    meaning: "The sign-in on a person's staff record was linked, changed or taken away.",
    emittedBy: ['hr.employee.update'],
    subscribed: true,
    payload: z.object({ employeeId: IdSchema }).strict(),
  },
  // The Executives are told while the person can still sign in (`left_can_sign_in`), once the night
  // that closes the sign-ins of people who left has had its turn: by the notification scan on the day
  // after. Where the platform closes none itself (`WORKSHOP_DEFAULTS.hr.signInAfterLeaving`), at once
  // when the last day has come.
  'hr.employee.left': {
    meaning:
      'HR marked a person as left, on a last day past or still to come; the Executives of the company are told while the person can still sign in.',
    emittedBy: ['hr.employee.deactivate'],
    subscribed: true,
    payload: z.object({ employeeId: IdSchema }).strict(),
  },
  'hr.employee.reinstated': {
    meaning:
      'HR put a person back on the staff list who was marked as left; a sign-in closed meanwhile stays closed.',
    emittedBy: ['hr.employee.leaving.cancel', 'hr.employee.reinstate'],
    subscribed: false,
    payload: z.object({ employeeId: IdSchema }).strict(),
  },
  // The schedule holds the leave only of people who go on visits.
  'projects.visit_people.changed': {
    meaning:
      "A person's role in a company, a crew they are in, or the visits given to them changed, or a visit of theirs moved, so their leave may have to come on the schedule or go off it.",
    emittedBy: [
      'admin.user.role.set',
      'projects.crew.save',
      'projects.slot.propose',
      'projects.slot.move',
      'projects.slot.cancel',
      'projects.slot.done',
      'projects.visit.book',
      'projects.project.complete',
      'projects.project.cancel',
      'projects.project.cancel_for_order',
      'projects.subsidy.credit',
      'projects.subsidy.cancel',
    ],
    subscribed: true,
    payload: z.object({ personId: IdSchema }).strict(),
  },
  // H2 reservations and availability
  'inventory.reservation.filled': {
    meaning:
      'Stock that arrived went to backorders of an item in a company, in order of confirmation: the orders that took some (up to 200) and how many they were; never a quantity.',
    emittedBy: ['inventory.reservation.fill'],
    subscribed: false,
    payload: z
      .object({
        itemId: IdSchema,
        count: z.number().int().min(1),
        salesOrderIds: z.array(IdSchema).min(1).max(200),
      })
      .strict(),
  },
  'inventory.reservation.extended': {
    meaning: "A person held an order's reservation longer, once, with a reason.",
    emittedBy: ['inventory.reservation.extend'],
    subscribed: false,
    payload: z.object({ reservationId: IdSchema, salesOrderId: IdSchema }).strict(),
  },
  'inventory.reservation.released': {
    meaning:
      "An order's reservation of an item was freed, by a person with a reason (it is back on order) or with the order's cancellation; the item's free stock goes to the backorders in the queue.",
    emittedBy: ['inventory.reservation.release', 'sales.order.cancel', 'inventory.surplus.reuse'],
    subscribed: true,
    payload: z
      .object({ reservationId: IdSchema, salesOrderId: IdSchema, itemId: IdSchema })
      .strict(),
  },
  'inventory.reservation.moved': {
    meaning:
      "A person reserved an order's stock from another hub instead: the old reservation, the hub and the new reservations.",
    emittedBy: ['inventory.reservation.move'],
    subscribed: true,
    payload: z
      .object({
        reservationId: IdSchema,
        salesOrderId: IdSchema,
        itemId: IdSchema,
        hubId: IdSchema,
        reservationIds: z.array(IdSchema).min(1).max(200),
      })
      .strict(),
  },
  'inventory.reservation.lapsed': {
    meaning:
      "The daily scan lapsed an order's reservations whose hold ran out: their stock is free and goes to the backorders of those items in the queue, and the order's quantity is back on order.",
    emittedBy: ['inventory.reservation.scan'],
    subscribed: true,
    payload: z
      .object({
        salesOrderId: IdSchema,
        reservationIds: z.array(IdSchema).min(1).max(200),
        itemIds: z.array(IdSchema).min(1).max(200),
      })
      .strict(),
  },
  'inventory.reservation.expiring': {
    meaning:
      "An order's reservations lapse on `expiresAt`: the order's owner (`ownerId`) and the company's Inventory Manager are told before.",
    emittedBy: ['inventory.reservation.scan'],
    subscribed: true,
    payload: z
      .object({
        salesOrderId: IdSchema,
        ownerId: IdSchema,
        expiresAt: z.iso.datetime(),
        reservationIds: z.array(IdSchema).min(1).max(200),
      })
      .strict(),
  },
  // D2 dispatch, challans and the e-way bill gate (docs/03-roadmap-appendix/phase3.md §8.1).
  'inventory.dispatch.readied': {
    meaning:
      'The goods of an order stand picked and packed: the payment the customer makes before they leave falls due, so that it stands in Payments due and is reminded.',
    emittedBy: ['inventory.dispatch.ready'],
    subscribed: true,
    payload: z.object({ dispatchId: IdSchema, salesOrderId: IdSchema }).strict(),
  },
  'inventory.dispatch.departed': {
    meaning:
      "A dispatch left its hub through the e-way bill gate: a delivery's customer gets the dispatched WhatsApp message, once, and the people on its project are told on their phones and in Notifications.",
    emittedBy: ['inventory.dispatch.depart'],
    subscribed: true,
    payload: z
      .object({
        dispatchId: IdSchema,
        kind: z.enum(['delivery', 'collect', 'transfer']),
        salesOrderId: IdSchema.nullable(),
      })
      .strict(),
  },
  'inventory.dispatch.delivered': {
    meaning:
      "A dispatch arrived with its photo; a delivery's order moved to partly dispatched or dispatched, and its money follows: one invoiced while the goods were on the road is invoiced, and closed when it is paid.",
    // F3: the engineer's arrival from the app, the same event.
    emittedBy: ['inventory.dispatch.deliver', 'inventory.dispatch.arrive'],
    subscribed: true,
    payload: z
      .object({
        dispatchId: IdSchema,
        salesOrderId: IdSchema.nullable(),
        orderComplete: z.boolean(),
      })
      .strict(),
  },
  'inventory.eway.alert': {
    meaning:
      "A dispatch on the road has an e-way bill lapsing within the warning hours, or lapsed: the dispatch's maker and the company's Inventory Managers are told, once a stage of each bill (INV-05).",
    emittedBy: ['inventory.eway.watch'],
    subscribed: true,
    payload: z
      .object({
        dispatchId: IdSchema,
        ewayBillId: IdSchema,
        createdBy: IdSchema,
        stage: z.enum(['lapsing', 'lapsed']),
        validUntil: z.iso.datetime(),
      })
      .strict(),
  },
  'inventory.dispatch.cancelled': {
    meaning: 'A dispatch not yet gone was cancelled; its picked stock went back to its bins.',
    emittedBy: ['inventory.dispatch.cancel'],
    subscribed: false,
    payload: z.object({ dispatchId: IdSchema, salesOrderId: IdSchema.nullable() }).strict(),
  },
  // R2 returns and the surplus pool: ids and quantities only, never a cost or a rate.
  'inventory.return.received': {
    meaning:
      "A customer's goods came back into the hub's quarantine bin; the order's delivered quantity fell, and what is sent again is back on order while what is credited is ended.",
    emittedBy: ['inventory.return.receive'],
    // fu-goods-and-money: the order's money follows what is left of it.
    subscribed: true,
    payload: z
      .object({
        returnId: IdSchema,
        dispatchId: IdSchema,
        salesOrderId: IdSchema,
        qty: StockQtySchema,
      })
      .strict(),
  },
  'inventory.return.answered': {
    meaning:
      "What becomes of a received return's line was put right: its goods are credited after all, or sent again after all; the order's money follows, and the item's free stock goes to its backorders.",
    emittedBy: ['inventory.return.answer'],
    subscribed: true,
    payload: z
      .object({ returnId: IdSchema, salesOrderId: IdSchema, itemId: IdSchema, qty: StockQtySchema })
      .strict(),
  },
  'inventory.return.closed': {
    meaning:
      'Every line of a customer return is decided: to storage, to leftover stock or written off.',
    emittedBy: ['inventory.return.dispose', 'inventory.return.receive'],
    subscribed: false,
    payload: z
      .object({
        returnId: IdSchema,
        qtyToStorage: StockQtySchema,
        qtyToSurplus: StockQtySchema,
        qtyScrapped: StockQtySchema,
      })
      .strict(),
  },
  'inventory.return.sent': {
    meaning:
      "Goods went back to the supplier from a receipt; the purchase order's received quantity fell.",
    emittedBy: ['inventory.return.send'],
    subscribed: false,
    payload: z
      .object({
        returnId: IdSchema,
        goodsReceiptId: IdSchema,
        purchaseOrderId: IdSchema,
        qty: StockQtySchema,
      })
      .strict(),
  },
  'inventory.return.cancelled': {
    meaning: 'A draft return was cancelled; nothing had moved.',
    emittedBy: ['inventory.return.cancel'],
    subscribed: false,
    payload: z.object({ returnId: IdSchema, kind: z.enum(['customer', 'supplier']) }).strict(),
  },
  'inventory.surplus.logged': {
    meaning:
      "Leftover stock entered a hub's surplus bin at zero value, from a dispatch, an order or a return.",
    emittedBy: ['inventory.surplus.log', 'inventory.return.dispose', 'inventory.return.receive'],
    subscribed: false,
    payload: z
      .object({
        source: z.enum(['dispatch', 'order', 'return']),
        sourceId: IdSchema,
        qty: StockQtySchema,
      })
      .strict(),
  },
  'inventory.surplus.reused': {
    meaning:
      "A draft dispatch's line took leftover stock; the same quantity of its reservation was freed.",
    emittedBy: ['inventory.surplus.reuse'],
    subscribed: false,
    payload: z.object({ dispatchId: IdSchema, lineId: IdSchema, qty: StockQtySchema }).strict(),
  },
  'inventory.surplus.scrapped': {
    meaning: 'Leftover stock was written off out of its surplus bin.',
    emittedBy: ['inventory.surplus.scrap'],
    subscribed: false,
    payload: z.object({ lotId: IdSchema, qty: StockQtySchema }).strict(),
  },
  'catalogue.kit.created': {
    meaning: 'A kit was added with its components.',
    emittedBy: ['catalogue.kit.create'],
    subscribed: false,
    payload: z.object({ components: z.number().int().min(1) }).strict(),
  },
  'catalogue.kit.updated': {
    meaning: "A kit's details or components changed.",
    emittedBy: ['catalogue.kit.update'],
    subscribed: false,
    payload: z.object({ components: z.number().int().min(1) }).strict(),
  },
  'catalogue.kit.archived': {
    meaning: 'A kit was withdrawn from sale.',
    emittedBy: ['catalogue.kit.archive'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'catalogue.pump_curve.set': {
    meaning: "A pump's curve was replaced; `points` counts its points.",
    emittedBy: ['catalogue.pump_curve.set'],
    subscribed: false,
    payload: z.object({ points: z.number().int().min(2).max(30) }).strict(),
  },
  'auth.session.revoked': {
    meaning: 'One session was ended by an administrator; the row stays for the sessions screen.',
    emittedBy: ['admin.session.revoke'],
    subscribed: false,
    payload: z.object({ userId: IdSchema, reason: z.literal('admin') }).strict(),
  },
  'admin.user.invited': {
    meaning:
      'A person was invited with a role; the server action then mails the link to set a password.',
    emittedBy: ['admin.user.invite'],
    subscribed: false,
    payload: z.object({ roleId: IdSchema }).strict(),
  },
  'admin.user.suspended': {
    meaning:
      'The sign-in of a person was closed, by an Executive or because they left, and they were signed out everywhere.',
    emittedBy: ['admin.user.suspend', 'hr.sign_in.close_left'],
    subscribed: false,
    payload: z.object({ revokedSessions: z.number().int().min(0) }).strict(),
  },
  'admin.user.two_factor_reset': {
    meaning: "A person's lost authenticator app was removed and they were signed out everywhere.",
    emittedBy: ['admin.user.two_factor.reset'],
    subscribed: false,
    payload: z.object({ revokedSessions: z.number().int().min(0) }).strict(),
  },
  'admin.user.reactivated': {
    meaning: 'A closed sign-in was opened again: the person may sign in, or use their invitation.',
    emittedBy: ['admin.user.reactivate'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'admin.user.roles_changed': {
    meaning:
      "A person's roles in the request's companies were replaced and they were signed out everywhere.",
    emittedBy: ['admin.user.role.set'],
    subscribed: false,
    payload: z.object({ roleId: IdSchema, revokedSessions: z.number().int().min(0) }).strict(),
  },
  'admin.team.created': {
    meaning: 'A team was made in a company, with nobody in it yet.',
    emittedBy: ['admin.team.create'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'admin.team.renamed': {
    meaning: 'A team was given another name, which everything that names it shows at once.',
    emittedBy: ['admin.team.rename'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'admin.team.archived': {
    meaning: 'A team with nobody in it was taken off the lists; its past targets keep its name.',
    emittedBy: ['admin.team.archive'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'admin.role.permissions_changed': {
    meaning:
      "A staff role's grants were replaced and its holders signed out, apart from the caller's own session.",
    emittedBy: ['admin.role.permissions.set'],
    subscribed: false,
    payload: z
      .object({
        roleId: IdSchema,
        grantCount: z.number().int().min(0),
        added: z.number().int().min(0),
        removed: z.number().int().min(0),
        rescoped: z.number().int().min(0),
        holders: z.number().int().min(0),
        revokedSessions: z.number().int().min(0),
      })
      .strict(),
  },
  'imports.job.committed': {
    meaning: 'Every valid row of an import job is in.',
    emittedBy: ['imports.job.commit_batch'],
    subscribed: false,
    payload: z
      .object({
        kind: ImportKindSchema,
        committedRows: z.number().int().min(0),
        batches: z.number().int().min(1),
      })
      .strict(),
  },
  'imports.job.failed': {
    meaning:
      'A batch of an import job failed, or its worker gave up after the last retry, and the job stopped; earlier batches stay until it is rolled back.',
    emittedBy: ['imports.job.commit_batch', 'imports.job.fail'],
    subscribed: false,
    payload: z
      .object({
        kind: ImportKindSchema,
        committedRows: z.number().int().min(0),
        failedBatch: z.number().int().min(1),
      })
      .strict(),
  },
  /**
   * The delivery check (`platform.probe.run`): its worker records when the event arrived, which
   * the Integration Health page compares with `requestedAt`, the moment the command ran.
   */
  'platform.probe.requested': {
    meaning:
      'The delivery check: its worker records when the event arrived, for Integration Health.',
    emittedBy: ['platform.probe.run'],
    subscribed: true,
    payload: z.object({ requestedAt: z.iso.datetime() }).strict(),
  },
  'imports.job.rolled_back': {
    meaning:
      'An import job was undone: its leads or customers archived, or the offices it added to the PIN code master removed.',
    emittedBy: ['imports.job.rollback'],
    subscribed: false,
    payload: z.object({ kind: ImportKindSchema, rolledBackRows: z.number().int().min(0) }).strict(),
  },
  // vs-buying
  'imports.job.discarded': {
    meaning:
      'An import job was thrown away before anything was added: its rows are cleared, and its file goes with the next import purge.',
    emittedBy: ['imports.job.discard'],
    subscribed: false,
    payload: z.object({ kind: ImportKindSchema, clearedRows: z.number().int().min(0) }).strict(),
  },
  // An upload landed and waits for its checks (`handleFileUploaded` in apps/web/src/workers/files).
  'files.file.uploaded': {
    meaning:
      'An upload landed and waits for its checks; sent again for a file whose checks stalled.',
    emittedBy: [
      'files.upload.complete',
      'files.file.recheck',
      'files.file.continue_check',
      'messaging.media.attach',
    ],
    subscribed: true,
    payload: z
      .object({
        purpose: FilePurposeSchema,
        // Set when a vault PDF's checks carry on: the pages kept so far.
        maskedPages: z.number().int().min(1).max(KNOWLEDGE_PDF_MAX_PAGES).optional(),
      })
      .strict(),
  },
  /**
   * A document to render (ADR 0009): delivered as a `PdfRenderJob` to `/api/v1/workers/pdf/render`,
   * which loads it, prints it with Chromium and stores the PDF (`apps/web/src/print`).
   */
  'print.document.requested': {
    meaning:
      'A document is to be printed: the render worker loads it, prints it with Chromium and stores the PDF.',
    emittedBy: [
      'print.proof.request',
      'sales.quote.create',
      'sales.quote.requote',
      // U2: a purchase order's PDF, on approval, on cancelling an approved order, and when a
      // person asks for it before the worker stored it.
      'procurement.po.approve',
      'procurement.po.cancel',
      'procurement.po.pdf.request',
      // FN1: a proforma's PDF.
      'finance.proforma.issue',
      // FN1: a cancelled proforma's PDF, printed again with "Cancelled" across it.
      'finance.proforma.cancel',
      // D2: a dispatch's delivery challan, numbered when it is ready to leave.
      'inventory.dispatch.ready',
      // D2: the challan of a cancelled dispatch, printed again marked cancelled.
      'inventory.dispatch.cancel',
      'finance.order.settle_cancelled',
      // J11: a project's handover kit, at the handover and when a person prepares it again.
      'projects.project.complete',
      'projects.subsidy.net_meter.install',
      'projects.subsidy.gate.approve',
      'projects.handover.kit.prepare',
      // HP1: a role's one-page guide.
      'help.guide.request',
      // J10: a gate's DISCOM pack, when the gate is sent or sent again, and by hand.
      'projects.subsidy.gate.submit',
      'projects.subsidy.gate.resubmit',
      'projects.subsidy.pack.prepare',
    ],
    subscribed: true,
    payload: z
      .object({
        documentType: PdfDocumentTypeSchema,
        documentId: IdSchema,
        version: z.number().int().min(1),
      })
      .strict(),
  },
  // Q1 labels
  /**
   * A sheet of QR labels to print (docs/03-roadmap-appendix/phase3.md §7.4): delivered as a
   * `PdfRenderJob` of `kind: 'labels'` to `/api/v1/workers/pdf/render`, which stores the PDF under
   * the sheet's id. The labels' own words are read by the worker, never carried here.
   */
  'print.labels.requested': {
    meaning:
      'A sheet of QR labels is to be printed: the render worker reads the serials, bins or packages, prints the labels at the stock size and stores the PDF.',
    emittedBy: ['inventory.label.print', 'inventory.label.reprint'],
    subscribed: true,
    payload: z
      .object({
        sheetId: IdSchema,
        labelKind: PrintableLabelKindSchema,
        size: LabelSizeSchema,
        ids: z.array(IdSchema).min(1).max(LABEL_SHEET_MAX),
      })
      .strict(),
  },
  /**
   * A vault file to read and index (docs/03-roadmap-appendix/phase1.md §8.4): delivered as an
   * `EmbeddingsIndexJob` to `/api/v1/workers/embeddings/index`. The event's company is the one the
   * uploaded file is stored in; `knowledgeEntityId` is the vault file's (null for the whole group).
   */
  'knowledge.file.index_requested': {
    meaning:
      'A Knowledge Vault file is ready to be read, cut into passages and embedded for search: once added with its upload checked, once its upload passes its checks, when indexed again, or when a recording’s transcript is corrected.',
    emittedBy: [
      'knowledge.file.add',
      'knowledge.file.reindex',
      'knowledge.transcript.correct',
      'files.file.mark_ready',
    ],
    subscribed: true,
    payload: z
      .object({
        knowledgeEntityId: EntityIdSchema.nullable(),
        sensitivity: KnowledgeSensitivitySchema,
      })
      .strict(),
  },
  /**
   * A Playbook directive changed (docs/03-roadmap-appendix/phase2.md §5.4). The event's company is
   * the one the request acted for; `directiveEntityId` is the directive's (null for the whole
   * group). `recheck` says its wording is new, so the conflict check is due; any change bumps the
   * Playbook's version, so the agents and Ask read the approved set again.
   */
  'knowledge.playbook.changed': {
    meaning:
      'A Playbook directive was drafted, edited, approved or retired, or a conflict on it was resolved; `recheck` says its wording is new and the conflict check is due.',
    emittedBy: [
      'knowledge.playbook.draft',
      'knowledge.playbook.draft_from_file',
      'knowledge.playbook.edit',
      'knowledge.playbook.approve',
      'knowledge.playbook.retire',
      'knowledge.playbook.resolve_conflict',
    ],
    subscribed: true,
    payload: z
      .object({
        directiveEntityId: EntityIdSchema.nullable(),
        change: z.enum(['drafted', 'edited', 'approved', 'retired', 'conflict_resolved']),
        state: PlaybookDirectiveStateSchema,
        recheck: z.boolean(),
      })
      .strict(),
  },
  /**
   * A WhatsApp message was queued (docs/03-roadmap-appendix/phase2.md §6.1): delivered as a
   * `MessagingSendJob` to `/api/v1/workers/messaging/send`, which checks and sends it once. The
   * aggregate is the thread; the payload is `MessageRequested` (ids and the kind only).
   */
  'messaging.message.requested': {
    meaning:
      'A WhatsApp message was queued on a thread: by a person, or by the platform (the welcome, the confirmation of a STOP, a milestone or a visit reminder, an answer to a quote button, a code or STATUS); the messaging worker checks and sends it.',
    emittedBy: [
      'messaging.message.send',
      'messaging.message.queue',
      'messaging.milestone.send',
      'messaging.answer.queue',
      'messaging.template.request',
      // J7: a project's request for documents.
      'documents.request.deliver',
      // J9: a visit's reminder the day before.
      'projects.visit.remind',
      // FN3: a payment reminder queued on the customer's chat.
      'finance.reminder.send',
    ],
    subscribed: true,
    payload: MessageRequested,
  },
  /**
   * A customer's WhatsApp message was stored on its thread, once (a repeat emits nothing). The
   * aggregate is the thread; the Concierge's worker (A3) reads the message from the thread.
   * `platform` marks a message the platform answers itself (STATUS, a one-time code), which no
   * agent drafts a reply to (`isHandledByPlatform()` in apps/web/src/workers/messaging).
   */
  'messaging.message.received': {
    meaning:
      "A customer's WhatsApp message (text or a file) was stored on its thread, once; `firstMessage` says it opened the thread, `platform` that the platform answers it itself (STATUS or a one-time code).",
    emittedBy: ['messaging.inbound.record'],
    subscribed: true,
    payload: z
      .object({
        messageId: IdSchema,
        kind: z.enum(['text', 'media']),
        accountId: IdSchema.nullable(),
        firstMessage: z.boolean(),
        platform: z.boolean(),
      })
      .strict(),
  },
  /**
   * A customer pressed a button of a WhatsApp message; the reply's id is in the stored message.
   * The platform answers a quote's Accept and Talk to us buttons (docs/03-roadmap-appendix/
   * phase2.md §7.1).
   */
  'messaging.button.pressed': {
    meaning:
      "A customer pressed a button of a WhatsApp message (a quick reply); the button's own id is stored with the message. The platform answers a quote's Accept and Talk to us buttons.",
    emittedBy: ['messaging.inbound.record'],
    subscribed: true,
    payload: z
      .object({
        messageId: IdSchema,
        accountId: IdSchema.nullable(),
        firstMessage: z.boolean(),
      })
      .strict(),
  },
  /**
   * A person asked the Caller Co-pilot for a brief on a lead (docs/03-roadmap-appendix/phase2.md
   * §7.3); the brief worker writes it, at most once an hour per lead.
   */
  'agents.brief.requested': {
    meaning:
      'A person asked the Caller Co-pilot for a brief on a lead; the brief worker writes one unless the lead had one within the hour.',
    emittedBy: ['agents.brief.request'],
    subscribed: true,
    payload: z.object({ requestedById: IdSchema }).strict(),
  },
  // --- AU1: Automatic and demotion (docs/03-roadmap-appendix/phase6.md §5) ----------------------
  /**
   * An agent ran a proposal on its own under Automatic, through the action type's command as its
   * own principal (`agents.run.record`); the aggregate is the agent action. The person the work
   * was for, or the lead's owner, is told.
   */
  'agents.action.executed': {
    meaning:
      'An agent ran one of its proposals on its own, as Automatic allows for its action type in that company; the person it was for is told.',
    emittedBy: ['agents.run.record'],
    subscribed: true,
    payload: z
      .object({
        agent: Code,
        actionType: Code,
        subjectType: z.enum(['opportunity', 'account', 'project']),
        subjectId: IdSchema,
        assigneeId: IdSchema.nullable(),
      })
      .strict(),
  },
  /**
   * An action type left Automatic for Needs approval by itself: its unedited share over the last
   * days fell under the rule, or a person reversed what it did. The aggregate is the setting; every
   * Executive is told.
   */
  'agents.autonomy.demoted': {
    meaning:
      'An action type of an agent went back from Automatic to Needs approval in one company, because too few of its recent actions stood unchanged or a person undid one; every Executive is told.',
    emittedBy: ['agents.autonomy.demote_check', 'agents.reversal.note'],
    subscribed: true,
    payload: z
      .object({
        agent: Code,
        actionType: Code,
        cause: z.enum(['unedited_share_low', 'reversed']),
      })
      .strict(),
  },
  // --- End of AU1 ---------------------------------------------------------------------------------
  // --- AG3: the Chief of Staff's morning briefing (docs/runs/phase6/ag3-chief-of-staff.md) -------
  /**
   * The Chief of Staff recorded a company's morning briefing (`agents.briefing.record`); the
   * aggregate is the briefing. Every Executive and General Manager of the company is told. The
   * event names the briefing only: never its words, a figure or a name.
   */
  'agents.briefing.recorded': {
    meaning:
      'The Chief of Staff recorded the morning briefing of one company; each of its Executives and General Managers is told it is ready.',
    emittedBy: ['agents.briefing.record'],
    subscribed: true,
    payload: z.object({}).strict(),
  },
  // --- End of AG3 ---------------------------------------------------------------------------------
  'calls.dial.completed': {
    meaning:
      'A click-to-dial call ended as the provider reported it: answered and completed, not answered, busy, failed or cancelled (`status`), with how long the customer was on the line.',
    emittedBy: ['calls.provider_call.record'],
    // The Caller Co-pilot's summary of a recorded call (docs/03-roadmap-appendix/phase2.md §7.3).
    subscribed: true,
    payload: z
      .object({
        opportunityId: IdSchema,
        callerId: IdSchema.nullable(),
        status: z.enum(PROVIDER_CALL_ENDS),
        durationSeconds: z.number().int().min(0).nullable(),
      })
      .strict(),
  },
  /**
   * A person who reads a call asked for its transcript again after it failed
   * (`calls.transcript.retry`); the summary worker transcribes and summarises it as it does an
   * ended dial. The aggregate is the provider call.
   */
  'calls.transcript.requested': {
    meaning:
      "A person asked for a recorded call's transcript again after it failed; the Caller Co-pilot's summary worker tries again.",
    emittedBy: ['calls.transcript.retry'],
    subscribed: true,
    payload: z.object({ requestedById: IdSchema }).strict(),
  },
  'calls.inbound.ringing': {
    meaning:
      "A customer's call to a company's IVR number is ringing a person (the one whose own dial phone the IVR rings); `accountIds` are the company's customers holding the caller's number, none when no customer does. The screen-pop is waiting for that person.",
    emittedBy: ['calls.inbound_call.record'],
    subscribed: false,
    payload: z
      .object({
        userId: IdSchema,
        accountIds: z.array(IdSchema).max(INBOUND_MATCH_LIMIT),
      })
      .strict(),
  },
  'calls.missed.recorded': {
    meaning:
      "A customer's call to a company's missed-call number was recorded on the lead it made or joined, with a callback for the lead's owner in calling hours (`taskId`, none when the lead has no owner or one is due already); the notify worker tells the owner.",
    emittedBy: ['calls.inbound_call.record'],
    subscribed: true,
    payload: z
      .object({
        opportunityId: IdSchema,
        ownerId: IdSchema.nullable(),
        taskId: IdSchema.nullable(),
      })
      .strict(),
  },
  'sales.quote.created': {
    meaning:
      'A quote was made for a lead, priced from the Price Master and taxed by the tax engine; `supersedesId` names the quote a re-quote replaced.',
    emittedBy: ['sales.quote.create', 'sales.quote.requote'],
    subscribed: false,
    payload: z
      .object({
        opportunityId: IdSchema,
        supersedesId: IdSchema.nullable(),
        lineCount: z.number().int().min(1),
      })
      .strict(),
  },
  'sales.quote.sent': {
    meaning:
      "A quote with its PDF was marked as sent to the customer by `sentBy`: recorded as handed over, or to go by the company's WhatsApp number on the chat `threadId`, which the platform sends as the `quote_sent` milestone (and tells `sentBy` when it cannot).",
    emittedBy: ['sales.quote.send'],
    subscribed: true,
    payload: z
      .object({
        opportunityId: IdSchema,
        pdfFileId: IdSchema,
        channel: z.enum(['recorded', 'whatsapp']),
        threadId: IdSchema.nullable(),
        sentBy: IdSchema,
      })
      .strict(),
  },
  'sales.quote.superseded': {
    meaning: 'A quote was replaced by a re-quote at current prices (`supersededById`).',
    emittedBy: ['sales.quote.requote'],
    subscribed: false,
    payload: z.object({ opportunityId: IdSchema, supersededById: IdSchema }).strict(),
  },
  'sales.quote.withdrawn': {
    meaning:
      'A quote was withdrawn: a draft or sent one with a reason a person gave or because another quote of its lead was accepted, or an accepted one whose order was cancelled.',
    emittedBy: [
      'sales.order.cancel',
      'sales.quote.accept',
      'sales.quote.accept_remote',
      'sales.quote.withdraw',
    ],
    subscribed: false,
    payload: z.object({ opportunityId: IdSchema }).strict(),
  },
  'sales.quote.expired': {
    meaning: 'The daily job marked a quote whose validity had passed as expired.',
    emittedBy: ['sales.quote.expire'],
    subscribed: false,
    payload: z.object({ opportunityId: IdSchema }).strict(),
  },
  'sales.quote.accepted': {
    meaning:
      "A sent quote was accepted (by a signed copy staff uploaded, or on WhatsApp by its Accept button and, for a large quote, a code) and became the order `orderId`; `acceptedBy` is the person who recorded it or the platform. The notify worker tells the lead's owner.",
    emittedBy: ['sales.quote.accept', 'sales.quote.accept_remote'],
    subscribed: true,
    payload: z
      .object({
        opportunityId: IdSchema,
        orderId: IdSchema,
        acceptedVia: z.enum(['whatsapp_reply', 'whatsapp_otp', 'signed_upload']),
        acceptedBy: IdSchema,
      })
      .strict(),
  },
  'sales.order.created': {
    meaning:
      'A sales order was made as a draft: from an accepted quote (`quoteId`), or a dealer order without one.',
    emittedBy: ['sales.quote.accept', 'sales.quote.accept_remote', 'sales.order.create'],
    subscribed: false,
    payload: z
      .object({
        accountId: IdSchema,
        quoteId: IdSchema.nullable(),
        opportunityId: IdSchema.nullable(),
        lineCount: z.number().int().min(1),
      })
      .strict(),
  },
  'sales.order.confirmed': {
    meaning:
      "A sales order was confirmed after the dealer credit check; `released` says an Executive released a hold on it. The platform sends the customer the `order_confirmed` milestone, drafts the project of an order that needs installing and plans the order's payment milestones.",
    emittedBy: ['sales.order.confirm'],
    subscribed: true,
    payload: z
      .object({ accountId: IdSchema, opportunityId: IdSchema.nullable(), released: z.boolean() })
      .strict(),
  },
  /**
   * The dealer credit check held a confirmation (SAL-07): the order stays a draft until the
   * Executive releases it. The notify worker tells the Executives who may release it and the
   * order's maker.
   */
  'sales.order.credit_held': {
    meaning:
      'Confirming a dealer order was held by the credit check (over the limit, an invoice overdue, or no limit set); the Executive may release it. The notify worker tells the Executives who may release it and the person who made the order.',
    emittedBy: ['sales.order.confirm'],
    subscribed: true,
    payload: z
      .object({
        accountId: IdSchema,
        createdBy: IdSchema,
        reason: z.enum(['credit_limit_exceeded', 'credit_overdue', 'credit_limit_missing']),
      })
      .strict(),
  },
  'sales.order.credit_released': {
    meaning:
      'The Executive released the credit hold of a draft order, with a reason, so its next confirmation passes the check once.',
    emittedBy: ['sales.credit.release'],
    subscribed: false,
    payload: z.object({ accountId: IdSchema }).strict(),
  },
  'sales.order.cancelled': {
    meaning:
      "A draft or confirmed sales order was cancelled with a reason; a confirmed order's commission is cancelled with it. Its project (J1) is cancelled by the platform while none of its steps is done, else kept and its Project Manager told; the platform cancels its live proforma and its waiting payments.",
    emittedBy: ['sales.order.cancel'],
    // FN1: the platform cancels the order's live proforma and its waiting payments.
    subscribed: true,
    payload: z
      .object({
        accountId: IdSchema,
        opportunityId: IdSchema.nullable(),
        fromState: z.enum(['draft', 'confirmed']),
      })
      .strict(),
  },
  'sales.commission.accrued': {
    meaning:
      "A referral partner's commission was recorded on a confirmed order by the partner's rule in force that day.",
    emittedBy: ['sales.order.confirm'],
    // HR3: the platform copies the commission into the incentive ledger.
    subscribed: true,
    payload: z.object({ orderId: IdSchema, partnerId: IdSchema, ruleId: IdSchema }).strict(),
  },
  // U1 vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3): ids and codes only,
  // never a rate. A vendor's events are filed under the company the request acts for.
  'procurement.vendor.created': {
    meaning: 'A vendor was added to the group’s vendor master.',
    emittedBy: ['procurement.vendor.create', 'imports.job.commit_batch'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'procurement.vendor.updated': {
    meaning: "A vendor's details, people or items supplied changed; `part` names which.",
    emittedBy: [
      'procurement.vendor.update',
      'procurement.vendor.contact.set',
      'procurement.item_vendor.set',
      'imports.job.commit_batch',
      'imports.job.rollback',
    ],
    subscribed: false,
    payload: z
      .object({
        part: z.enum(['details', 'contacts', 'items']),
        itemId: IdSchema.optional(),
      })
      .strict(),
  },
  'procurement.vendor.archived': {
    meaning: 'A vendor left the active vendor list; its quotes stay on record.',
    emittedBy: ['procurement.vendor.archive'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'procurement.quote.recorded': {
    meaning:
      "A supplier's quote for an item was recorded, for one company or the group; the rate stays in the quote.",
    emittedBy: ['procurement.quote.record'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema, itemId: IdSchema, forGroup: z.boolean() }).strict(),
  },
  'procurement.quote.withdrawn': {
    meaning: "A supplier's quote was withdrawn before it ended.",
    emittedBy: ['procurement.quote.withdraw'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema, itemId: IdSchema, forGroup: z.boolean() }).strict(),
  },
  // R3 warranty claims (docs/03-roadmap-appendix/phase3.md §7.5): ids only, never a cost.
  'inventory.warranty.raised': {
    meaning: 'A warranty claim was raised on a customer, or on the serial they reported.',
    emittedBy: ['inventory.warranty.raise'],
    subscribed: false,
    payload: z.object({ accountId: IdSchema, serialId: IdSchema.nullable() }).strict(),
  },
  'inventory.warranty.serial_identified': {
    meaning: "A warranty claim's failed serial was identified, in warranty.",
    emittedBy: ['inventory.warranty.identify_serial', 'inventory.warranty.raise'],
    subscribed: false,
    payload: z.object({ serialId: IdSchema }).strict(),
  },
  'inventory.warranty.replaced': {
    meaning:
      'A replacement was given from stock on a warranty claim; its cost stays on the claim, restricted.',
    emittedBy: ['inventory.warranty.replace'],
    subscribed: false,
    payload: z.object({ replacementSerialId: IdSchema, faultyReturned: z.boolean() }).strict(),
  },
  'inventory.warranty.rma_raised': {
    meaning:
      "A warranty claim's failed serial was sent to its supplier with their return reference.",
    emittedBy: ['inventory.warranty.rma_raise'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema }).strict(),
  },
  'inventory.warranty.rejected': {
    meaning: 'A warranty claim was rejected: out of warranty, or not a fault.',
    emittedBy: ['inventory.warranty.reject'],
    subscribed: false,
    payload: z.object({}).strict(),
  },
  'inventory.warranty.closed': {
    meaning:
      "A warranty claim was closed by the supplier's settlement; the amount stays restricted.",
    emittedBy: ['inventory.warranty.settle'],
    subscribed: false,
    payload: z.object({ settlement: WarrantySettlementSchema }).strict(),
  },
  // U2 purchase orders and goods receipt (docs/03-roadmap-appendix/phase3.md §7.2): ids, codes and
  // counts only, never a rate or an amount.
  'procurement.po.drafted': {
    meaning:
      'A purchase order was drafted, by a person or by the reorder job (`source`), with its number of lines.',
    emittedBy: ['procurement.po.create', 'procurement.reorder.draft'],
    subscribed: true,
    payload: z
      .object({
        source: z.enum(['manual', 'reorder']),
        vendorId: IdSchema,
        lineCount: z.number().int().min(1),
      })
      .strict(),
  },
  'procurement.po.approved': {
    meaning: 'A purchase order was approved and may be sent to the vendor.',
    emittedBy: ['procurement.po.approve'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema }).strict(),
  },
  'procurement.po.sent': {
    meaning:
      'A purchase order was sent to its vendor: by email (`email`, to the person named), or marked sent by hand. The render worker prints its PDF as approved, or finds it stored, and by email mails it, telling the sender when it cannot.',
    emittedBy: ['procurement.po.send'],
    // U2: the purchase order mailer.
    subscribed: true,
    payload: z
      .object({
        vendorId: IdSchema,
        via: z.enum(['email', 'by_hand']),
        vendorContactId: IdSchema.nullable(),
        /** The person who sent it: the email's reply-to, and who is told when it does not go. */
        sentBy: IdSchema,
      })
      .strict(),
  },
  'procurement.po.cancelled': {
    meaning: 'A purchase order was cancelled before any goods came in.',
    emittedBy: ['procurement.po.cancel'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema }).strict(),
  },
  'procurement.po.closed': {
    meaning: 'A purchase order was closed, with what was still to come short-closed.',
    emittedBy: ['procurement.po.close'],
    subscribed: false,
    payload: z.object({ vendorId: IdSchema, shortClosed: z.boolean() }).strict(),
  },
  'procurement.receipt.posted': {
    meaning:
      'Goods came in against a purchase order: the receipt, its number of lines and whether the order is now fully received.',
    emittedBy: ['procurement.grn.post'],
    subscribed: false,
    payload: z
      .object({
        purchaseOrderId: IdSchema,
        lineCount: z.number().int().min(1),
        fullyReceived: z.boolean(),
      })
      .strict(),
  },
  'procurement.receipt.reversed': {
    meaning: 'A goods receipt was reversed whole and its goods taken back out of stock.',
    emittedBy: ['procurement.grn.reverse'],
    subscribed: false,
    payload: z.object({ purchaseOrderId: IdSchema }).strict(),
  },
  // FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
  'finance.proforma.issued': {
    meaning:
      "A proforma of a confirmed order was issued with the order's lines and tax copied, and numbered from the company's proforma series.",
    emittedBy: ['finance.proforma.issue'],
    subscribed: false,
    payload: z.object({ orderId: IdSchema, lineCount: z.number().int().min(1) }).strict(),
  },
  'finance.proforma.cancelled': {
    meaning: 'A proforma was cancelled with a reason; its number stays used.',
    emittedBy: ['finance.proforma.cancel', 'finance.order.settle_cancelled'],
    subscribed: false,
    payload: z.object({ orderId: IdSchema }).strict(),
  },
  'finance.milestones.planned': {
    meaning:
      "An order's payment milestones were planned from its company's terms for its segment (`templateVersion` null: the named default); `dueCount` of them fell due at once.",
    emittedBy: ['finance.milestone.plan', 'finance.milestone.plan_confirmed'],
    subscribed: false,
    payload: z
      .object({
        count: z.number().int().min(1).max(10),
        dueCount: z.number().int().min(0).max(10),
        templateVersion: z.number().int().min(1).nullable(),
      })
      .strict(),
  },
  'finance.milestones.plan_failed': {
    meaning:
      "The platform could not plan a confirmed order's payments (`reason`: the terms' fixed amounts pass its total, a loan's gate could not be read, or its dealer has no credit days); Accounts are told, and its dispatch waits until they are planned.",
    emittedBy: ['finance.milestone.plan_confirmed'],
    subscribed: true,
    payload: z.object({ reason: PaymentPlanFailureSchema }).strict(),
  },
  'finance.milestone.waived': {
    meaning: 'The Executive waived a payment milestone of an order, with a reason.',
    emittedBy: ['finance.milestone.waive'],
    subscribed: false,
    payload: z.object({ orderId: IdSchema }).strict(),
  },
  'finance.milestone.let_go': {
    meaning:
      'The Executive let the goods of an order go before a payment their dispatch waited for, with a reason; it stays owed.',
    emittedBy: ['finance.milestone.let_go'],
    subscribed: false,
    payload: z.object({ orderId: IdSchema }).strict(),
  },
  'finance.terms.published': {
    meaning: "An Executive published a new version of a company's payment terms for a segment.",
    emittedBy: ['finance.terms.publish'],
    subscribed: false,
    payload: z.object({ segment: Code, version: z.number().int().min(1) }).strict(),
  },
  // J1 projects and the standard flow (docs/03-roadmap-appendix/phase4.md §6.1).
  'projects.project.drafted': {
    meaning:
      'A project was made for a confirmed order, by the platform or by a Project Manager, with its checklist copied; the Project Orchestrator looks at its first step.',
    emittedBy: ['projects.project.draft', 'projects.project.create'],
    subscribed: true,
    payload: z.object({ salesOrderId: IdSchema, accountId: IdSchema }).strict(),
  },
  'projects.project.milestone_completed': {
    meaning:
      "A step of a project's checklist was done, in order; the Project Orchestrator looks at the next step.",
    emittedBy: ['projects.milestone.complete', 'projects.qc.signoff'],
    subscribed: true,
    payload: z.object({ accountId: IdSchema, milestoneId: IdSchema }).strict(),
  },
  'projects.project.held': {
    meaning: 'A project was put on hold; the reason stays on the project.',
    emittedBy: ['projects.project.hold'],
    subscribed: false,
    payload: z.object({ accountId: IdSchema }).strict(),
  },
  'projects.project.completed': {
    meaning:
      'A project was completed: with every step of its checklist done, or, for PM Surya Ghar, when the subsidy reached the customer (J4).',
    emittedBy: ['projects.project.complete', 'projects.subsidy.credit'],
    subscribed: false,
    payload: z.object({ accountId: IdSchema }).strict(),
  },
  'projects.project.cancelled': {
    meaning:
      'A project was cancelled, by a Project Manager (a PM Surya Ghar project with its subsidy flow) or by the platform because its order was cancelled before any step was done; the reason stays on the project.',
    emittedBy: [
      'projects.project.cancel',
      'projects.project.cancel_for_order',
      // J4: a PM Surya Ghar project is cancelled with its subsidy flow.
      'projects.subsidy.cancel',
    ],
    subscribed: false,
    payload: z.object({ accountId: IdSchema }).strict(),
  },
  'projects.project.order_cancelled': {
    meaning:
      'The order of a project was cancelled after a step of the project was done, so the platform kept the project; the notify worker tells its owner, or the Project Managers of its company when it has none.',
    emittedBy: ['projects.project.cancel_for_order'],
    subscribed: true,
    payload: z.object({ accountId: IdSchema, salesOrderId: IdSchema }).strict(),
  },
  'projects.project.site_missing': {
    meaning:
      'Someone checked in at a project whose site is not entered, so no distance could be measured; the notify worker tells its owner, or the Project Managers of its company when it has none, once a project.',
    emittedBy: ['hr.attendance.check_in'],
    subscribed: true,
    payload: z.object({ checkInId: IdSchema }).strict(),
  },
  // AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5): a step of a project in
  // progress ran past its days and its alert was raised; the notify worker tells the project's
  // owner, or the company's General Managers when it has none. The aggregate is the alert.
  'projects.sla.alerted': {
    meaning:
      "A step of a project in progress ran past its days; its owner, or the company's General Managers when it has none, is told.",
    emittedBy: ['projects.sla.alert'],
    subscribed: true,
    payload: z.object({ projectId: IdSchema, milestoneId: IdSchema }).strict(),
  },
  // J9 visit booking (docs/03-roadmap-appendix/phase4.md §8.2): a visit a person confirmed, or a
  // confirmed visit a person moved, which the customer is told of (`visit_booked`, once per visit
  // and confirmed time). The aggregate is the visit; ids and the time only.
  'projects.visit.booked': {
    meaning:
      "A person confirmed a visit to a project's step, or moved a confirmed one to another time, engineer or crew; the customer is told who comes and when, unless they were last told the same, and the engineer or crew on it are told on their phones and in Notifications.",
    emittedBy: ['projects.slot.confirm', 'projects.slot.move', 'projects.visit.book'],
    subscribed: true,
    payload: z.object({ projectId: IdSchema, startsAt: z.iso.datetime() }).strict(),
  },
  // F5: a confirmed visit cancelled, told to its engineer or crew (the notice `visit_cancelled`)
  // and, with the other visits of the same act, to the customer (the milestone `visit_cancelled`).
  'projects.visit.cancelled': {
    meaning:
      "A confirmed visit to a project's step was cancelled, by a person or because its project was completed or cancelled before it; the people on it are told on their phones and in Notifications, and the customer on WhatsApp of every such visit whose time, as they were told it, is still to come, once for the whole act: `visits` lists the act's visits on its last event and is empty on the others.",
    emittedBy: [
      'projects.slot.cancel',
      'projects.project.complete',
      'projects.project.cancel',
      'projects.project.cancel_for_order',
      'projects.subsidy.credit',
      'projects.subsidy.cancel',
    ],
    subscribed: true,
    payload: VisitCancelledPayload,
  },
  // The people of a confirmed visit changed: whoever it was taken from is told as if it were
  // cancelled (`visit_cancelled`), and whoever joined its crew that it is theirs (`visit_assigned`).
  'projects.visit.people_changed': {
    meaning:
      'A confirmed visit was taken from people, by moving it to somebody else or by taking them off its crew, or people joined its crew; each of them is told on their phones and in Notifications. Ids and the time only.',
    emittedBy: ['projects.slot.move', 'projects.crew.save'],
    subscribed: true,
    payload: VisitPeopleChangedPayload,
  },
  // Leave approved over a visit that was booked already.
  'projects.visit.person_away': {
    meaning:
      "Leave was approved for a person who is on a visit still to come in those days; whoever looks after the project is told in Notifications. Ids and the visit's start only.",
    emittedBy: ['projects.unavailability.record_leave'],
    subscribed: true,
    payload: z
      .object({ projectId: IdSchema, awayId: IdSchema, startsAt: z.iso.datetime() })
      .strict(),
  },
  // J2 customer loans (docs/03-roadmap-appendix/phase4.md §6.2): ids and the state, never an
  // amount, a lender or a reason.
  'crm.loan.created': {
    meaning: "A customer's loan was applied for on an order, with what it holds back.",
    emittedBy: ['crm.loan.create'],
    subscribed: false,
    payload: z
      .object({ accountId: IdSchema, salesOrderId: IdSchema, state: z.literal('applied') })
      .strict(),
  },
  'crm.loan.sanctioned': {
    meaning: "The lender sanctioned a customer's loan for an amount.",
    emittedBy: ['crm.loan.sanction'],
    // FN1: the order's payments the loan held fall due (`finance.order.follow`).
    subscribed: true,
    payload: z
      .object({ accountId: IdSchema, salesOrderId: IdSchema, state: z.literal('sanctioned') })
      .strict(),
  },
  'crm.loan.disbursed': {
    meaning: "The lender paid out a customer's sanctioned loan.",
    emittedBy: ['crm.loan.disburse'],
    // FN1: the order's payments the loan held fall due (`finance.order.follow`).
    subscribed: true,
    payload: z
      .object({ accountId: IdSchema, salesOrderId: IdSchema, state: z.literal('disbursed') })
      .strict(),
  },
  'crm.loan.rejected': {
    meaning:
      "The lender turned down a customer's loan; the owner of the order's lead, or of the customer where the order has none, is told so another route can be offered.",
    emittedBy: ['crm.loan.reject'],
    // The notify worker tells the owner (the machine's `notify_owner`).
    subscribed: true,
    payload: z
      .object({
        accountId: IdSchema,
        salesOrderId: IdSchema,
        opportunityId: IdSchema.nullable(),
        fromState: z.enum(['applied', 'sanctioned']),
        state: z.literal('rejected'),
        rejectedBy: IdSchema,
      })
      .strict(),
  },
  /**
   * What a customer's loan held back is released: the order's dispatch (J8), when the loan reached
   * the state the dispatch waits for, or when a person recorded that the order no longer waits on
   * a turned-down loan (`crm.loan.gates.waive`). Raised only when the dispatch was released; a
   * Phase 5 milestone compares its own loan gate with `state`.
   */
  'crm.loan.gates_released': {
    meaning:
      "What a customer's loan held back is released: the order's dispatch may leave, as the loan reached the state it waited for or the order no longer waits on a turned-down loan.",
    emittedBy: ['crm.loan.sanction', 'crm.loan.disburse', 'crm.loan.gates.waive'],
    // FN1: the order's payments the loan held fall due (`finance.order.follow`).
    subscribed: true,
    payload: z
      .object({
        salesOrderId: IdSchema,
        state: z.enum(['sanctioned', 'disbursed', 'rejected']),
        // True: the event is raised only when the dispatch was released.
        dispatch: z.boolean(),
      })
      .strict(),
  },
  // HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4).
  'help.feedback.submitted': {
    meaning:
      'A person sent feedback about a screen from its help panel; the people of the company who read feedback are told.',
    emittedBy: ['help.feedback.submit'],
    // The notify worker tells the Executives (`feedback_received`).
    subscribed: true,
    payload: z.object({ screen: HelpScreenSchema, authorId: IdSchema }).strict(),
  },
  // DP1 privacy rights (docs/runs/phase7/dp1-privacy-rights.md): the file's id only.
  'privacy.export.requested': {
    meaning:
      "An Executive asked for the export of a person's records, to answer their access request.",
    emittedBy: ['privacy.request.export'],
    // The worker builds the export and records it on the request (`privacy.export.record`).
    subscribed: true,
    payload: z.object({ fileId: IdSchema }).strict(),
  },
  'privacy.files.erased': {
    meaning:
      "A person's records were erased: the files that held them (copies of quotes not kept, the WhatsApp files they sent, recordings of calls to them) lose their bytes.",
    emittedBy: ['privacy.request.erase'],
    // The worker deletes each file's bytes from the store in the file's own company, which may be
    // another than the case's (`apps/web/src/workers/privacy`); the hourly files sweep takes any
    // the store refused.
    subscribed: true,
    payload: z
      .object({
        files: z
          .array(z.object({ id: IdSchema, entityId: EntityIdSchema }).strict())
          .min(1)
          .max(200),
      })
      .strict(),
  },
  // J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5).
  /**
   * A person asked a project's customer for a step's missing documents. Its worker queues the
   * company's `documents_requested` template on the customer's chat, with the list in the message
   * catalogue's words (`documents.request.deliver`), once.
   */
  'documents.request.created': {
    meaning:
      "A person asked a project's customer on WhatsApp for the documents a step still needs; the platform queues the company's template with the list, once.",
    emittedBy: ['documents.request.create'],
    subscribed: true,
    payload: z
      .object({
        projectId: IdSchema,
        requirementKeys: z.array(DocumentRequirementKeySchema).min(1).max(9),
      })
      .strict(),
  },
  /**
   * A customer's WhatsApp photo or PDF passed its checks: scanned and masked. J7's worker takes it in
   * as a document when its chat's customer has an open document request, and does nothing otherwise.
   */
  'messaging.media.checked': {
    meaning:
      "A customer's WhatsApp photo or PDF passed its checks; it is taken in as a document when the customer was asked for documents.",
    emittedBy: ['files.file.mark_ready'],
    subscribed: true,
    payload: z.object({}).strict(),
  },
  /**
   * A person rejected a document waiting for them; its masked copy, marked removed, has its bytes
   * deleted by the worker.
   */
  'documents.intake.rejected': {
    meaning:
      'A person rejected a document a customer sent on WhatsApp; the copy kept of it is deleted.',
    emittedBy: ['documents.intake.reject'],
    subscribed: true,
    payload: z.object({ maskedFileId: IdSchema.nullable() }).strict(),
  },
  // J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1): ids and codes
  // only, never a number from the portal, a load or a rejection's reason.
  'projects.subsidy.opened': {
    meaning:
      "A PM Surya Ghar project's subsidy flow was opened at the survey, with its portal registration, feasibility and net meter gates.",
    emittedBy: ['projects.project.draft', 'projects.project.create', 'projects.subsidy.open'],
    subscribed: false,
    payload: z.object({ accountId: IdSchema }).strict(),
  },
  'projects.subsidy.stage_moved': {
    meaning:
      "A PM Surya Ghar project's subsidy flow moved to its next stage, or completed when the subsidy reached the customer, or was cancelled.",
    emittedBy: [
      'projects.subsidy.load.enhance',
      'projects.subsidy.survey.complete',
      'projects.subsidy.load.sanction',
      'projects.subsidy.registration.approve',
      'projects.subsidy.feasibility.approve',
      'projects.subsidy.agreement.sign',
      'projects.subsidy.material.deliver',
      'projects.subsidy.installation.complete',
      'projects.subsidy.qc.signoff',
      'projects.subsidy.net_meter.install',
      'projects.subsidy.credit',
      'projects.subsidy.cancel',
      // The approval of a gate moves the project past its stage by the stage's own command.
      'projects.subsidy.gate.approve',
    ],
    subscribed: true,
    payload: z
      .object({ accountId: IdSchema, fromStage: SubsidyStageSchema, stage: SubsidyStageSchema })
      .strict(),
  },
  'projects.subsidy.gate_submitted': {
    meaning:
      'A subsidy gate was submitted to the portal or the DISCOM with its documents filed, for the first time or again after a rejection.',
    emittedBy: ['projects.subsidy.gate.submit', 'projects.subsidy.gate.resubmit'],
    subscribed: false,
    payload: z
      .object({
        accountId: IdSchema,
        gateId: IdSchema,
        gate: SubsidyGateKeySchema,
        resubmitted: z.boolean(),
      })
      .strict(),
  },
  'projects.subsidy.gate_approved': {
    meaning:
      'The portal or the DISCOM approved a subsidy gate, recorded by a person other than its submitter; the project moved past the gated stage.',
    emittedBy: ['projects.subsidy.gate.approve'],
    subscribed: false,
    payload: z
      .object({ accountId: IdSchema, gateId: IdSchema, gate: SubsidyGateKeySchema })
      .strict(),
  },
  'projects.subsidy.gate_rejected': {
    meaning:
      'The portal or the DISCOM returned a subsidy gate; its reason stays in the gate history until it is resubmitted.',
    emittedBy: ['projects.subsidy.gate.reject'],
    subscribed: false,
    payload: z
      .object({ accountId: IdSchema, gateId: IdSchema, gate: SubsidyGateKeySchema })
      .strict(),
  },
  // J6 QC inspections (docs/03-roadmap-appendix/phase4.md §7.3): ids only. A cost line raises
  // no event, so no cost value ever leaves for the queue (PRD PRJ-05).
  'projects.qc.submitted': {
    meaning: "A project's quality checklist for a step was filled and submitted for sign-off.",
    emittedBy: ['projects.qc.submit'],
    subscribed: false,
    payload: z.object({ projectId: IdSchema, milestoneId: IdSchema }).strict(),
  },
  'projects.qc.signed_off': {
    meaning:
      "A project's submitted quality check was signed off by someone other than its submitter, so its step may be marked done.",
    emittedBy: ['projects.qc.signoff'],
    subscribed: false,
    payload: z.object({ projectId: IdSchema, milestoneId: IdSchema }).strict(),
  },
  'projects.qc.rejected': {
    meaning:
      "A project's submitted quality check was turned down with what to put right; a new one is submitted for the step.",
    emittedBy: ['projects.qc.reject'],
    // F5: the person who submitted it is told (the notice `qc_rejected`).
    subscribed: true,
    payload: z.object({ projectId: IdSchema, milestoneId: IdSchema }).strict(),
  },
  // J11 handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1): ids
  // and counts only. The handover's events are of the handover (aggregate `project_handover`),
  // a CMC reminder of its project.
  'projects.project.handed_over': {
    meaning:
      "A project was handed over: a standard project at its completion, a PM Surya Ghar project at its net meter's approval; its installed serials' warranties are dated and, for PM Surya Ghar, its CMC opened.",
    emittedBy: [
      'projects.project.complete',
      'projects.subsidy.net_meter.install',
      'projects.subsidy.gate.approve',
    ],
    subscribed: false,
    payload: z
      .object({
        accountId: IdSchema,
        projectId: IdSchema,
        serialsRegistered: z.number().int().min(0),
        cmcId: IdSchema.nullable(),
      })
      .strict(),
  },
  'projects.handover.kit_ready': {
    meaning:
      "A project's handover kit was printed and attached to its handover; the customer is sent it on WhatsApp once.",
    emittedBy: ['projects.handover.kit.attach'],
    subscribed: true,
    payload: z.object({ projectId: IdSchema, fileId: IdSchema }).strict(),
  },
  'projects.cmc.reminder_due': {
    meaning:
      "A year of a PM Surya Ghar installation's maintenance contract starts within the reminder days, or the contract ends then (`last`); the company's General Managers are told.",
    emittedBy: ['projects.cmc.remind'],
    subscribed: true,
    payload: z
      .object({
        cmcId: IdSchema,
        year: z.number().int().min(1).max(10),
        last: z.boolean(),
      })
      .strict(),
  },
  // TC3 reconciliation (docs/03-roadmap-appendix/phase5.md §7.1).
  'tally.batch.ingested': {
    meaning:
      "A Tally connector's batch stored new or changed sales, receipts or credit notes of a company (`vouchers` of them); the platform reconciles them.",
    emittedBy: ['tally.batch.ingest'],
    subscribed: true,
    payload: z.object({ vouchers: z.number().int().min(1) }).strict(),
  },
  'tally.vouchers.tombstoned': {
    meaning:
      "Vouchers of a company gone from Tally's daily list became tombstones (`count` of them); the platform undoes what they did.",
    emittedBy: ['tally.snapshot.record', 'tally.snapshot.confirm'],
    subscribed: true,
    payload: z.object({ count: z.number().int().min(1) }).strict(),
  },
  'finance.order.paid': {
    meaning:
      "A reconciled Tally receipt left an order owing nothing (a credit note never does); a referral partner's commission on it is released.",
    emittedBy: ['finance.recon.match', 'finance.recon.link', 'finance.recon.link_rest'],
    // HR3: the platform releases the order's incentives confirmed by its payment.
    subscribed: true,
    payload: z.object({ voucherId: IdSchema }).strict(),
  },
  // HR3: an undone receipt left owing again an order receipts had paid in full.
  'finance.order.unpaid': {
    meaning:
      "A reconciled voucher's link was undone and left owing again an order that owed nothing; the platform withdraws the incentives its payment had released.",
    emittedBy: ['finance.recon.match', 'finance.recon.unlink'],
    subscribed: true,
    payload: z.object({ voucherId: IdSchema }).strict(),
  },
} as const satisfies Record<string, CatalogueEntrySpec>;

export type EventType = keyof typeof eventCatalogue;
export const EVENT_TYPES = Object.keys(eventCatalogue) as EventType[];
export const EventTypeSchema = z.enum(EVENT_TYPES as [EventType, ...EventType[]]);

export type EventPayload<T extends EventType> = z.infer<(typeof eventCatalogue)[T]['payload']>;

/** The payload as stored in `outbox_events.payload_json` and delivered to workers. */
export type StoredEventPayload = Record<string, unknown> & { v: typeof EVENT_VERSION };

export function isEventType(type: string): type is EventType {
  return Object.hasOwn(eventCatalogue, type);
}

export function isSubscribed(type: string): boolean {
  return isEventType(type) && eventCatalogue[type].subscribed;
}

/**
 * Whether an event goes to its workers: its type is subscribed and its payload does not carry the
 * type's `undeliveredWhen` flag. An event that does not is marked delivered without being sent.
 */
export function isDelivered(type: string, payload: Readonly<Record<string, unknown>>): boolean {
  if (!isEventType(type)) return false;
  const entry: CatalogueEntrySpec = eventCatalogue[type];
  if (!entry.subscribed) return false;
  return entry.undeliveredWhen === undefined || payload[entry.undeliveredWhen] !== true;
}

export type ParsedEvent =
  | { ok: true; payload: StoredEventPayload }
  | { ok: false; problem: 'unknown_type' | 'bad_payload'; issues: string[] };

/** Checks a payload against its type and adds the version; used by `ctx.emit()`. */
export function parseEventPayload(type: string, payload: unknown): ParsedEvent {
  if (!isEventType(type)) return { ok: false, problem: 'unknown_type', issues: [] };
  const parsed = eventCatalogue[type].payload.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      problem: 'bad_payload',
      issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }
  return { ok: true, payload: { ...(parsed.data as Record<string, unknown>), v: EVENT_VERSION } };
}

/** What the publisher sends for one event (docs/03-roadmap-appendix/backend-weeks-3-5.md §4.2). */
export const DeliveredEvent = z
  .object({
    id: IdSchema,
    sequence: z.string().regex(/^\d+$/),
    type: EventTypeSchema,
    entityId: EntityIdSchema,
    aggregateType: z.string().min(1).max(64),
    aggregateId: z.string().min(1).max(64),
    payload: z.record(z.string(), z.unknown()).and(z.object({ v: z.literal(EVENT_VERSION) })),
  })
  .strict();
export type DeliveredEvent = z.infer<typeof DeliveredEvent>;

/** One catalogue entry with its payload as JSON Schema, for `docs/data/events.md` (`pnpm db:docs`). */
export interface EventCatalogueEntry {
  type: EventType;
  meaning: string;
  emittedBy: readonly string[];
  subscribed: boolean;
  payload: Record<string, unknown>;
}

/** The catalogue in its own order, each payload as JSON Schema, and the envelope a worker gets. */
export function describeEventCatalogue(): {
  version: typeof EVENT_VERSION;
  envelope: Record<string, unknown>;
  events: EventCatalogueEntry[];
} {
  return {
    version: EVENT_VERSION,
    envelope: z.toJSONSchema(DeliveredEvent),
    events: EVENT_TYPES.map((type) => ({
      type,
      meaning: eventCatalogue[type].meaning,
      emittedBy: eventCatalogue[type].emittedBy,
      subscribed: eventCatalogue[type].subscribed,
      payload: z.toJSONSchema(eventCatalogue[type].payload),
    })),
  };
}
