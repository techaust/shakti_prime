import type { DeliveredEvent, EventType, Principal } from '@shakti/contracts';
import {
  bumpPlaybookVersion,
  checkPlaybook,
  indexKnowledgeFile,
  type KeyValue,
} from '@shakti/domain';
import { hostedRuntime } from '../../auth/deps';
import { aiProvider } from '../../integrations/ai';
import { requireFileStore } from '../../files/uploads';
import { handleFileUploaded } from '../files/handle-file-uploaded';
import { indexJobOf } from '../knowledge/job';
import { discardVaultMasker, maskingConfigured, vaultMasker } from '../ocr/vault-masker';
import { handleHandoverEvent } from '../handover/handover-event';
import { handleProjectDraft } from '../projects/draft-event';
import { handleLeaveEvent } from '../projects/leave-event';
import { handleOrderCancelled } from '../projects/order-cancelled-event';
import { handlePersonLeaveChanged } from '../projects/person-leave-event';
import { handleNoticeEvent } from '../notify/notify-event';
// G6: the demotion's notice, then its alert.
import { notifyThenReportDemotion } from '../agent-alerts';
import { handleTriageEvent } from '../triage/triage-event';
import { handleOrchestratorEvent } from '../orchestrator/orchestrator-event';
import { handleSizingEvent } from '../sizing/sizing-event';
import { handleBriefEvent, handleCallSummaryEvent } from '../copilot/copilot-event';
import { handleConciergeEvent } from '../concierge/concierge-event';
import { labelsJobOf, purchaseOrderSentJobOf, renderJobOf } from '../pdf/job';
import { sendJobOf } from '../messaging/job';
import { whatsappButtonSecret } from '../messaging/button-secret';
import { recordProbeArrival } from './probe';
import { handleFillEvent } from '../reservations/fill-event';

/** What a handler is given: the system principal for the event's company and the shared store. */
export interface EventHandlerContext {
  /** `system:workers`, scoped to the event's company; commands run as it (`executeCommand`). */
  principal: Principal;
  keyValue: KeyValue;
  requestId: string;
  now: Date;
  /** When the delivery began, on `performance.now()`'s clock (the route's start when routed). */
  startedAt: number;
}

/**
 * Handles one delivered event. A handler that changes data does it through `executeCommand` as
 * `ctx.principal`; a `DomainError` it throws is answered with its code, and every code but
 * `validation_failed`, `forbidden` and `not_found` is delivered again.
 */
export type EventHandler = (event: DeliveredEvent, ctx: EventHandlerContext) => Promise<void>;

/**
 * How a worker treats the order of its events (docs/03-roadmap-appendix/phase1.md §5.2). QStash keeps no order
 * between messages:
 * - `every` (the default) handles every event exactly once by its id, whatever arrives first, so
 *   a failed older event's retry still runs after a newer one succeeded;
 * - `latest-only` is for a worker that needs only an aggregate's latest state: it skips an event
 *   no newer than the last one it handled for that aggregate (`seq:{type}:{aggregateType}:{id}`).
 */
export type EventOrdering = 'every' | 'latest-only';

export interface EventWorker {
  handle: EventHandler;
  ordering?: EventOrdering;
}

/**
 * The worker of every subscribed event type. A type is `subscribed: true` in the event catalogue
 * exactly when it has a worker here, which a test checks, and its QStash URL group `evt-<type>`
 * points at `/api/v1/workers/outbox/<type>`.
 */
export const EVENT_WORKERS: Partial<Record<EventType, EventWorker>> = {
  'platform.probe.requested': {
    handle: (event, ctx) => recordProbeArrival(event, ctx.keyValue, ctx.now),
  },
  // The checks of an upload (docs/04-architecture.md §9). Every event is handled: a re-drive from
  // Integration health is a new event for the same file, and the checks start from its status.
  'files.file.uploaded': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleFileUploaded(event, {
        // No store on a hosted runtime without S3: `integration_unavailable`, delivered again.
        store: requireFileStore(),
        principal: ctx.principal,
        hosted: hostedRuntime(),
        // Without the OCR model a vault photo or PDF is refused at once, not delivered again.
        ...(maskingConfigured() ? { masker: vaultMasker, discardMasker: discardVaultMasker } : {}),
        keyValue: ctx.keyValue,
        requestId: ctx.requestId,
        startedAt: ctx.startedAt,
      });
    },
  },
  // A document to print (ADR 0009). Hosted, the publisher sends this type to the render route
  // as a `PdfRenderJob` instead (`EVENT_JOB_ROUTES` in ../qstash.ts); without a queue it is
  // rendered here, in the process that committed it. Each job's file id makes a repeat harmless.
  'print.document.requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      // Loaded on first use, so Chromium's driver stays out of every other worker's start.
      const { renderPdfJob } = await import('../pdf/render-job');
      const { renderDeps } = await import('../pdf/deps');
      await renderPdfJob(renderJobOf(event), renderDeps(ctx.principal, ctx.requestId));
    },
  },
  // Q1: a sheet of QR labels, rendered as a document is: hosted, the publisher sends it to the
  // render route (`EVENT_JOB_ROUTES`); without a queue it is printed here. The sheet's id is its
  // file's, so a repeat is harmless.
  'print.labels.requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { renderPdfJob } = await import('../pdf/render-job');
      const { renderDeps } = await import('../pdf/deps');
      await renderPdfJob(labelsJobOf(event), renderDeps(ctx.principal, ctx.requestId));
    },
  },
  // A vault file to read and index (docs/03-roadmap-appendix/phase1.md §8.4). Hosted, the publisher sends this
  // type to the index route as an `EmbeddingsIndexJob` (`EVENT_JOB_ROUTES`); without a queue it is
  // indexed here. A file no longer waiting is answered as it stands, so a repeat is harmless.
  'knowledge.file.index_requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      // Loaded on first use, so the Word reader stays out of every other worker's start.
      const { indexDeps } = await import('../knowledge/index-deps');
      await indexKnowledgeFile(
        indexJobOf(event),
        indexDeps(ctx.principal, ctx.requestId, ctx.keyValue),
      );
    },
  },
  // A Playbook directive changed (docs/03-roadmap-appendix/phase2.md §5.4): a new version id, so
  // the agents and Ask read the approved directives again, then the conflict check of the draft
  // whose wording is new, or of the drafts an approval made stale. A repeat bumps the version once
  // more and checks only what is still unchecked.
  'knowledge.playbook.changed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await bumpPlaybookVersion(ctx.keyValue);
      await checkPlaybook(event, {
        principal: ctx.principal,
        provider: aiProvider(),
        requestId: ctx.requestId,
        hosted: hostedRuntime(),
      });
    },
  },
  // A lead that reached Qualified goes to a Lead Converter, or to the Sales Team Lead when none
  // qualifies (docs/03-roadmap-appendix/phase1.md §8.2). Handled in this route's own process, within
  // seconds of the event; an event whose lead did not reach Qualified is left alone.
  'crm.opportunity.stage_moved': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleHandoverEvent(event, ctx);
    },
  },
  // The Triage agent on each new lead (docs/03-roadmap-appendix/phase1.md §9, A1): in Shadow it
  // records what it would propose and changes nothing. A repeat records nothing twice.
  // The Caller Co-pilot (A2, docs/03-roadmap-appendix/phase2.md §7.3): a brief a person asked for,
  // and the summary of a recorded call. Each records nothing twice for a repeat.
  'agents.brief.requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleBriefEvent(event, ctx);
    },
  },
  'calls.dial.completed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleCallSummaryEvent(event, ctx);
    },
  },
  // A failed call transcript a person asked for again: the same work as an ended dial's.
  'calls.transcript.requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleCallSummaryEvent(event, ctx);
    },
  },
  'crm.lead.created': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleTriageEvent(event, ctx);
    },
  },
  // AG2: a project's first step (drafted) and its next one (a step done, with J11's installation
  // message below) start the Project Orchestrator, as its own principal.
  'projects.project.drafted': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleOrchestratorEvent(event, ctx);
    },
  },
  // AG1: the Sizing & Quote agent on each sizing a person records: at Suggest it files the draft
  // quote it proposes in the lead owner's inbox. A repeat records nothing twice.
  'crm.sizing.recorded': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleSizingEvent(event, ctx);
    },
  },
  // A queued WhatsApp message (docs/06-api.md §6). Hosted, the publisher sends this type to the
  // messaging route as a `MessagingSendJob` (`EVENT_JOB_ROUTES`); without a queue it is checked and
  // sent here. A message is taken once, so a repeat never sends it twice.
  'messaging.message.requested': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { sendQueuedMessage } = await import('../messaging/send');
      const { sendDeps } = await import('../messaging/send-deps');
      await sendQueuedMessage(
        sendJobOf(event),
        sendDeps(ctx.principal, ctx.keyValue, ctx.requestId, hostedRuntime()),
      );
    },
  },
  // The WhatsApp Concierge (A3, docs/03-roadmap-appendix/phase2.md §7.2) on each customer message
  // of a chat the assistant answers: in Shadow it records the reply it would draft and sends
  // nothing. A message the platform answers itself is never the Concierge's. A repeat records
  // nothing twice.
  'messaging.message.received': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleConciergeEvent(event, ctx);
    },
  },
  // A quote sent by WhatsApp and an order confirmed go to the customer as their milestones
  // (docs/03-roadmap-appendix/phase2.md §7.1), once per subject however often delivered.
  'sales.quote.sent': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleQuoteSent } = await import('../messaging/milestones');
      await handleQuoteSent(event, ctx);
    },
  },
  // D2: a delivery that left its hub goes to the customer as the `dispatched` milestone, once per
  // dispatch however often delivered. F5: the people on its project are told
  // (`material_dispatched`). Each runs whatever the other answered, and both are safe to repeat,
  // so a failure of either is delivered again.
  'inventory.dispatch.departed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleDispatchDeparted } = await import('../messaging/milestones');
      const message = await Promise.allSettled([handleDispatchDeparted(event, ctx)]);
      await notify(event, ctx);
      if (message[0].status === 'rejected') throw message[0].reason;
    },
  },
  // fu-goods-and-money: what is paid before the goods leave falls due as they stand ready, and an
  // order whose invoice came first is invoiced as they arrive, and closed when it is paid.
  'inventory.dispatch.readied': { ordering: 'every', handle: orderMoved },
  'inventory.dispatch.delivered': { ordering: 'every', handle: orderMoved },
  // A return: what is credited is asked for no longer, and what is sent again is invoiced again as it
  // arrives. An answer put right may free stock for another order, or ask for it again.
  'inventory.return.received': { ordering: 'every', handle: orderMoved },
  'inventory.return.answered': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await orderMoved(event, ctx);
      await handleFillEvent(event, ctx);
    },
  },
  // J1: a confirmed order that needs installing also gets its project (docs/03-roadmap-appendix/
  // phase4.md §6.1), drafted first, since it waits on no outside service; once per order.
  'sales.order.confirmed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleProjectDraft(event, ctx);
      // The customer's message, and (FN1) the order's payment milestones: each runs whatever the
      // other answered, and both are safe to repeat, so a failure of either is delivered again.
      const { handleOrderConfirmed } = await import('../messaging/milestones');
      const { handleOrderConfirmedMilestones } = await import('../finance/plan-milestones');
      const message = await Promise.allSettled([handleOrderConfirmed(event, ctx)]);
      await handleOrderConfirmedMilestones(event, ctx);
      if (message[0].status === 'rejected') throw message[0].reason;
    },
  },
  // J1: a cancelled order's project is cancelled while none of its steps is done, else kept and
  // its Project Manager told (`projects.project.order_cancelled`, a notice). FN1: its live proforma
  // and waiting payments are cancelled with it. Each runs whatever the other answered, and both are
  // safe to repeat, so a failure of either is delivered again.
  'sales.order.cancelled': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleOrderCancelledFinance } = await import('../finance/order-followups');
      const project = await Promise.allSettled([handleOrderCancelled(event, ctx)]);
      await handleOrderCancelledFinance(event, ctx);
      if (project[0].status === 'rejected') throw project[0].reason;
      // HR3: the order's incentives not released are cancelled; safe to repeat.
      const { handleOrderCancelledIncentives } = await import('../hr/incentives');
      await handleOrderCancelledIncentives(event, ctx);
    },
  },
  // A quote's Accept or Talk to us pressed on WhatsApp (§7.1): checked and answered by the
  // platform; one acceptance makes one order however often it arrives.
  'messaging.button.pressed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleQuotePress } = await import('../messaging/quote-press');
      await handleQuotePress(event, {
        principal: ctx.principal,
        keyValue: ctx.keyValue,
        requestId: ctx.requestId,
        now: () => new Date(),
        buttonSecret: whatsappButtonSecret(),
      });
    },
  },
  // The notices people act on (docs/03-roadmap-appendix/phase1.md §8.1). Hosted, the publisher sends these
  // types to the notify route as a `NotifyJob` (`EVENT_JOB_ROUTES`); without a queue they are
  // handled here. Each notice is one per person and reason, so a repeat writes nothing new.
  // An assigned lead also gets the Caller Co-pilot's brief (docs/03-roadmap-appendix/phase2.md
  // §7.3), after its notices; so this type runs on its own event route, whose minute holds both.
  'crm.opportunity.assigned': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await notify(event, ctx);
      await handleBriefEvent(event, ctx);
    },
  },
  'crm.duplicate.found': { ordering: 'every', handle: notify },
  'crm.enquiry.routed': { ordering: 'every', handle: notify },
  'sales.order.credit_held': { ordering: 'every', handle: notify },
  // FN1: a confirmed order's payments the platform could not plan, told to Accounts.
  'finance.milestones.plan_failed': { ordering: 'every', handle: notify },
  'sales.quote.accepted': { ordering: 'every', handle: notify },
  // A missed call's callback, told to the lead's owner (docs/03-roadmap-appendix/phase2.md §7.4).
  'calls.missed.recorded': { ordering: 'every', handle: notify },
  // p2-fixes (I1 re-check N2): an enquiry that joined a nurtured lead, told to its owner.
  'crm.lead.attached': { ordering: 'every', handle: notify },
  // U2: a reorder draft tells the company's order writers.
  'procurement.po.drafted': { ordering: 'every', handle: notify },
  // D2: an e-way bill on the road lapsing or lapsed, told to the dispatch's maker and the company's
  // Inventory Managers.
  'inventory.eway.alert': { ordering: 'every', handle: notify },
  // U2: a purchase order sent (review R2). Hosted, the publisher sends this type to the render
  // route (`EVENT_JOB_ROUTES`); without a queue it is printed here. Its PDF as approved is printed
  // or found stored and, sent by email, mailed to the vendor's person, or its sender is told to
  // send it themselves.
  'procurement.po.sent': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { renderPdfJob } = await import('../pdf/render-job');
      const { renderDeps } = await import('../pdf/deps');
      await renderPdfJob(purchaseOrderSentJobOf(event), renderDeps(ctx.principal, ctx.requestId));
    },
  },
  // H2: stock into a bin, or a hold that ended, goes to the item's backorders in order of
  // confirmation (docs/03-roadmap-appendix/phase3.md §7.1); a hold about to end is told to the
  // order's owner and the company's Inventory Managers. U2: a stock issue or loss runs the reorder
  // check, debounced per company and item (review finding 5), after the fill, so it counts what
  // the fill set aside. The two read disjoint movements (into a bin, out of one); a redelivery
  // runs both again, and each is safe to repeat.
  'inventory.stock.moved': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await fill(event, ctx);
      const { handleStockMovedReorder } = await import('../procurement-reorder');
      await handleStockMovedReorder(event, ctx);
    },
  },
  'inventory.reservation.released': { ordering: 'every', handle: fill },
  'inventory.reservation.moved': { ordering: 'every', handle: fill },
  'inventory.reservation.lapsed': { ordering: 'every', handle: fill },
  'inventory.reservation.expiring': { ordering: 'every', handle: notify },
  // J1: a project kept for its cancelled order, told to its owner or the Project Managers.
  'projects.project.order_cancelled': { ordering: 'every', handle: notify },
  // A check-in at a project whose site is not entered, told to the same people once a project.
  'projects.project.site_missing': { ordering: 'every', handle: notify },
  // J9: a visit confirmed (or moved once confirmed) goes to the customer as `visit_booked`
  // (docs/03-roadmap-appendix/phase4.md §8.2), once per visit and time however often delivered.
  // F5: the visit's engineer or crew are told too (`visit_assigned`). Each runs whatever the other
  // answered, and both are safe to repeat, so a failure of either is delivered again.
  'projects.visit.booked': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleVisitBooked } = await import('../messaging/milestones');
      const message = await Promise.allSettled([handleVisitBooked(event, ctx)]);
      await notify(event, ctx);
      if (message[0].status === 'rejected') throw message[0].reason;
    },
  },
  // J11: a project's installation (its standard `install` step done, or its PM Surya Ghar stage
  // moved from installation to QC) and its handover kit, once printed, go to the customer as the
  // `installed` and `handover_kit` milestones, once per project however often delivered; a year
  // of a CMC starting soon, or its end, is told to the company's General Managers.
  // AG2: a step done also starts the Project Orchestrator on the project's next step. Each runs
  // whatever the other answered, and both are safe to repeat, so a failure of either is delivered
  // again.
  'projects.project.milestone_completed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const installed = await Promise.allSettled([projectInstalled(event, ctx)]);
      await handleOrchestratorEvent(event, ctx);
      if (installed[0].status === 'rejected') throw installed[0].reason;
    },
  },
  'projects.subsidy.stage_moved': { ordering: 'every', handle: projectInstalled },
  'projects.handover.kit_ready': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleHandoverKitReady } = await import('../messaging/milestones');
      await handleHandoverKitReady(event, ctx);
    },
  },
  'projects.cmc.reminder_due': { ordering: 'every', handle: notify },
  // A confirmed visit cancelled goes to the customer as `visit_cancelled`, once for all the visits
  // of one act, and whoever cancelled is told when it cannot. F5: the visit's engineer or crew are
  // told too. Each runs whatever the other answered, as a visit booked does.
  'projects.visit.cancelled': {
    ordering: 'every',
    handle: async (event, ctx) => {
      const { handleVisitCancelled } = await import('../messaging/milestones');
      const message = await Promise.allSettled([handleVisitCancelled(event, ctx)]);
      await notify(event, ctx);
      if (message[0].status === 'rejected') throw message[0].reason;
    },
  },
  // A confirmed visit taken from people, or joined with their crew: each of them is told.
  'projects.visit.people_changed': { ordering: 'every', handle: notify },
  // Leave approved over a visit to come: the project's people are told.
  'projects.visit.person_away': { ordering: 'every', handle: notify },
  // F5: a quality check turned down, told to the person who submitted it.
  'projects.qc.rejected': { ordering: 'every', handle: notify },
  // J2: a loan turned down, told to the owner of the order's lead or customer.
  'crm.loan.rejected': { ordering: 'every', handle: notify },
  // HP1: feedback from the help panel, told to the company's Executives.
  'help.feedback.submitted': { ordering: 'every', handle: notify },
  // A person marked as left who can still sign in, told to the company's Executives.
  'hr.employee.left': { ordering: 'every', handle: notify },
  // AU1: an agent acted on its own; an agent went back to asking for approval.
  'agents.action.executed': { ordering: 'every', handle: notify },
  // AG2: the person a late step's alert was raised to, or the General Managers, are told.
  'projects.sla.alerted': { ordering: 'every', handle: notify },
  // G6: every Executive is told, then the owner through Sentry (`agents.demoted`).
  'agents.autonomy.demoted': {
    ordering: 'every',
    handle: (e, ctx) => notifyThenReportDemotion(e, ctx),
  },
  // AG3: the morning briefing is ready.
  'agents.briefing.recorded': { ordering: 'every', handle: notify },
  // FN1 with J2: a loan's move lets the order's payments it held fall due (review finding 4).
  'crm.loan.sanctioned': { ordering: 'every', handle: orderMoved },
  'crm.loan.disbursed': { ordering: 'every', handle: orderMoved },
  'crm.loan.gates_released': { ordering: 'every', handle: orderMoved },
  // DP1: the export of a person's records for their access request. The file's id makes a repeat
  // harmless: a file already recorded is not built again.
  'privacy.export.requested': { ordering: 'every', handle: privacyExport },
  // DP1: the bytes of the files an erasure marked deleted; a repeat deletes nothing more.
  'privacy.files.erased': { ordering: 'every', handle: privacyErasedFiles },
  // J7: a project's ask for documents sent on WhatsApp once; a customer's checked WhatsApp file
  // taken in, classified and filed or left for a person; a rejected document's copy deleted.
  'documents.request.created': { ordering: 'every', handle: documentsEvent('requested') },
  'messaging.media.checked': { ordering: 'every', handle: documentsEvent('media') },
  'documents.intake.rejected': { ordering: 'every', handle: documentsEvent('rejected') },
  // TC3: the company's waiting Tally vouchers reconciled after a batch or a snapshot.
  'tally.batch.ingested': { ordering: 'every', handle: tallyVouchers },
  'tally.vouchers.tombstoned': { ordering: 'every', handle: tallyVouchers },
  // HR3: an order's incentives released on its payment and withdrawn when it owes again, and a
  // partner's commission copied into the incentive ledger; each reads the order as it stands.
  'finance.order.paid': { ordering: 'every', handle: incentives('paid') },
  'finance.order.unpaid': { ordering: 'every', handle: incentives('unpaid') },
  'sales.commission.accrued': { ordering: 'every', handle: incentives('commission') },
  // Approved leave is the person's time away on the visit schedule, and leave HR cancels comes off
  // it: each event makes the schedule equal the leave, however often or in whatever order it is
  // delivered. A visit already booked on those days shows as a clash and is not moved.
  'hr.leave.approved': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleLeaveEvent(event, ctx);
    },
  },
  'hr.leave.changed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handleLeaveEvent(event, ctx);
    },
  },
  // A sign-in linked late, corrected or taken away, and a person who starts or stops going on
  // visits: all their leave moves, in every company that holds any, as it is read now.
  'hr.employee.sign_in_changed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handlePersonLeaveChanged('employee', event, ctx);
    },
  },
  'projects.visit_people.changed': {
    ordering: 'every',
    handle: async (event, ctx) => {
      await handlePersonLeaveChanged('person', event, ctx);
    },
  },
};

/** DP1: an erasure's files lose their bytes. */
async function privacyErasedFiles(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  const { deleteErasedFiles } = await import('../privacy/erased-files-event');
  await deleteErasedFiles(event, { requestId: ctx.requestId, store: requireFileStore() });
}

/** DP1: a person's export, built and recorded by the worker principal of the request's company. */
async function privacyExport(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  // Loaded on first use, so the export's catalogue stays out of every other worker's start.
  const { buildPrivacyExportJob } = await import('../privacy/export-event');
  await buildPrivacyExportJob(event, {
    principal: ctx.principal,
    requestId: ctx.requestId,
    // No store on a hosted runtime without S3: `integration_unavailable`, delivered again.
    store: requireFileStore(),
    hosted: hostedRuntime(),
  });
}

/** HR3: the incentive worker of an order's payment, its undoing, or a partner's commission. */
function incentives(kind: 'paid' | 'unpaid' | 'commission'): EventHandler {
  return async (event, ctx) => {
    const worker = await import('../hr/incentives');
    if (kind === 'paid') await worker.handleOrderPaidIncentives(event, ctx);
    else if (kind === 'unpaid') await worker.handleOrderUnpaidIncentives(event, ctx);
    else await worker.handleCommissionAccrued(event, ctx);
  };
}

/** J7's handlers, loaded on first use so the PDF drawing stays out of every other worker's start. */
function documentsEvent(kind: 'requested' | 'media' | 'rejected'): EventHandler {
  return async (event, ctx) => {
    const handlers = await import('../documents/documents-event');
    if (kind === 'requested') await handlers.handleDocumentRequestCreated(event, ctx);
    else if (kind === 'media') await handlers.handleWhatsAppMediaChecked(event, ctx);
    else await handlers.handleDocumentIntakeRejected(event, ctx);
  };
}

/** J11: a project's installation, as the `installed` milestone. */
async function projectInstalled(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  const { handleProjectInstalled } = await import('../messaging/milestones');
  await handleProjectInstalled(event, ctx);
}

/** TC3: Tally vouchers matched to their orders, or their effects undone. */
async function tallyVouchers(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  const { handleTallyVouchers } = await import('../finance/reconcile');
  await handleTallyVouchers(event, ctx);
}

/** A step of an order's goods or of its customer's loan: its money follows (`finance.order.follow`). */
async function orderMoved(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  const { handleOrderMoved } = await import('../finance/order-followups');
  await handleOrderMoved(event, ctx);
}

/** The backorder fill after an event that brought or freed stock. */
async function fill(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  await handleFillEvent(event, ctx);
}

/** Every notifying event is handled the same way: its notices, then their pushes. */
async function notify(event: DeliveredEvent, ctx: EventHandlerContext): Promise<void> {
  await handleNoticeEvent(event, ctx);
}

/** The worker of a type, or undefined for a type no worker handles. */
export function workerFor(type: string): EventWorker | undefined {
  return Object.hasOwn(EVENT_WORKERS, type) ? EVENT_WORKERS[type as EventType] : undefined;
}
