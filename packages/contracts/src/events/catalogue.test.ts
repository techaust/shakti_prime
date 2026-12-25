import { describe, expect, it } from 'vitest';
import { newId } from '../ids';
import {
  DeliveredEvent,
  EVENT_TYPES,
  EVENT_VERSION,
  isEventType,
  isSubscribed,
  parseEventPayload,
} from './catalogue';

describe('the event catalogue', () => {
  it('names every type <aggregate>.<verb_past> in snake case', () => {
    for (const type of EVENT_TYPES) expect(type).toMatch(/^[a-z]+(\.[a-z_]+)+$/);
  });

  it('adds the version to a payload that fits its type', () => {
    const parsed = parseEventPayload('crm.lead.created', {
      pipelineKey: 'pump',
      sourceCode: null,
      existingAccount: false,
    });
    expect(parsed).toEqual({
      ok: true,
      payload: { pipelineKey: 'pump', sourceCode: null, existingAccount: false, v: EVENT_VERSION },
    });
  });

  it('refuses a type that is not in the catalogue', () => {
    expect(parseEventPayload('crm.lead.vanished', {})).toMatchObject({
      ok: false,
      problem: 'unknown_type',
    });
    expect(isEventType('toString')).toBe(false);
  });

  it('refuses extra keys, so no free text or contact detail slips into an event', () => {
    const parsed = parseEventPayload('admin.user.suspended', {
      revokedSessions: 2,
      reason: 'left the company',
    });
    expect(parsed).toMatchObject({ ok: false, problem: 'bad_payload' });
  });

  it('refuses a payload missing a field', () => {
    expect(parseEventPayload('pricing.price.changed', { newPrice: '10.00' })).toMatchObject({
      ok: false,
      problem: 'bad_payload',
    });
  });

  it('subscribes only the types a worker handles (apps/web/src/workers/events/registry.ts)', () => {
    expect(EVENT_TYPES.filter(isSubscribed).sort()).toEqual(
      [
        // AU1: an agent acted on its own, told to the person it was for; an agent went back to
        // asking for approval, told to every Executive.
        'agents.action.executed',
        'agents.autonomy.demoted',
        // AG3: the morning briefing is ready, told to the company's Executives and General Managers.
        'agents.briefing.recorded',
        // The Caller Co-pilot's brief on demand and the summary of an ended dial (A2).
        'agents.brief.requested',
        'calls.dial.completed',
        'calls.missed.recorded',
        // A failed call transcript, asked for again by a person.
        'calls.transcript.requested',
        'crm.duplicate.found',
        'crm.enquiry.routed',
        // An enquiry that joined a nurtured lead, told to its owner (p2-fixes).
        'crm.lead.attached',
        'crm.lead.created',
        // J2: a loan turned down, told to the owner of the order's lead or customer.
        'crm.loan.rejected',
        // FN1 with J2: a loan's move lets the order's payments it held fall due.
        'crm.loan.disbursed',
        'crm.loan.gates_released',
        'crm.loan.sanctioned',
        'crm.opportunity.assigned',
        'crm.opportunity.stage_moved',
        // AG1: the Sizing & Quote agent proposes a quote from a sizing a person recorded.
        'crm.sizing.recorded',
        // J7: an ask for documents sent, a checked WhatsApp file taken in, a rejected copy deleted.
        'documents.intake.rejected',
        'documents.request.created',
        'messaging.media.checked',
        'files.file.uploaded',
        // FN1: an order's payments the platform could not plan, told to Accounts.
        'finance.milestones.plan_failed',
        // HP1: feedback from the help panel, told to the Executives.
        'help.feedback.submitted',
        // D2: a delivery that left sends its milestone; an e-way bill lapsing or lapsed is told.
        'inventory.dispatch.departed',
        // fu-goods-and-money: an order's money follows its goods as they stand ready.
        'inventory.dispatch.readied',
        'inventory.dispatch.delivered',
        'inventory.eway.alert',
        // What became of goods that came back: the order, its money and what waits for stock follow.
        'inventory.return.answered',
        'inventory.return.received',
        // H2: stock into a bin and ended holds go to the fill; a hold ending soon is told. U2: the
        // reorder check after a stock issue or loss.
        'inventory.reservation.expiring',
        'inventory.reservation.lapsed',
        'inventory.reservation.moved',
        'inventory.reservation.released',
        'inventory.stock.moved',
        'knowledge.file.index_requested',
        'knowledge.playbook.changed',
        'messaging.button.pressed',
        'messaging.message.requested',
        // The WhatsApp Concierge on each customer message (A3).
        'messaging.message.received',
        'platform.probe.requested',
        'print.document.requested',
        // DP1: the export of a person's records, built by the worker.
        'privacy.export.requested',
        'privacy.files.erased',
        // U2: a reorder draft, told to the company's order writers.
        'procurement.po.drafted',
        // U2: the purchase order mailer.
        'procurement.po.sent',
        // J1: a project kept for its cancelled order, told to its Project Manager.
        // AG2: a project drafted or a step done starts the Project Orchestrator.
        'projects.project.drafted',
        'projects.project.milestone_completed',
        'projects.project.order_cancelled',
        // A check-in at a project with no site, told to whoever runs it.
        'projects.project.site_missing',
        // AG2: a late step's alert, told to the owner or the General Managers.
        'projects.sla.alerted',
        // F5: a quality check turned down, told to the person who submitted it.
        'projects.qc.rejected',
        // J9: a visit confirmed, told to the customer (`visit_booked`); F5: and to its engineer
        // or crew (`visit_assigned`).
        'projects.visit.booked',
        // F5: a confirmed visit cancelled, told to its engineer or crew and to the customer.
        'projects.visit.cancelled',
        // A confirmed visit taken from its people, or joined with its crew: told to each of them.
        'projects.visit.people_changed',
        // Leave approved over a visit: told to whoever looks after the project.
        'projects.visit.person_away',
        // J11: an installation and a handover kit, told to the customer (`installed`,
        // `handover_kit`); a CMC's yearly reminder, told to the General Managers. A step done
        // (`projects.project.milestone_completed`, above) is AG2's and J11's.
        'projects.subsidy.stage_moved',
        'projects.handover.kit_ready',
        'projects.cmc.reminder_due',
        // A sheet of QR labels (Q1).
        'print.labels.requested',
        // J1 and FN1: a cancelled order's project, and its proforma and waiting payments, are
        // cancelled with it.
        'sales.order.cancelled',
        'sales.order.confirmed',
        'sales.order.credit_held',
        'sales.quote.accepted',
        'sales.quote.sent',
        // TC3: a Tally batch or snapshot's vouchers reconciled.
        'tally.batch.ingested',
        'tally.vouchers.tombstoned',
        // HR3: an order's incentives released, withdrawn as it owes again, and a partner's
        // commission copied into the incentive ledger.
        'finance.order.paid',
        'finance.order.unpaid',
        'sales.commission.accrued',
        // HR1's approved leave written on J5's schedule as time away.
        'hr.leave.approved',
        // Its cancellation, a changed sign-in, and who goes on visits: the same time away.
        'hr.leave.changed',
        'hr.employee.sign_in_changed',
        // A person marked as left who can still sign in, told to the company's Executives.
        'hr.employee.left',
        'projects.visit_people.changed',
      ].sort(),
    );
    expect(isSubscribed('crm.lead.vanished')).toBe(false);
  });

  it('carries the delivery check as a moment and nothing else', () => {
    const requestedAt = '2026-09-29T10:00:00.000Z';
    expect(parseEventPayload('platform.probe.requested', { requestedAt })).toEqual({
      ok: true,
      payload: { requestedAt, v: EVENT_VERSION },
    });
    expect(
      parseEventPayload('platform.probe.requested', { requestedAt: 'yesterday' }),
    ).toMatchObject({ ok: false, problem: 'bad_payload' });
  });

  it('describes the delivered message, version included', () => {
    const message = {
      id: newId(),
      sequence: '42',
      type: 'admin.user.reactivated',
      entityId: 1,
      aggregateType: 'user',
      aggregateId: newId(),
      payload: { v: EVENT_VERSION },
    };
    expect(DeliveredEvent.parse(message)).toEqual(message);
    expect(DeliveredEvent.safeParse({ ...message, payload: {} }).success).toBe(false);
    expect(DeliveredEvent.safeParse({ ...message, extra: 1 }).success).toBe(false);
  });
});
