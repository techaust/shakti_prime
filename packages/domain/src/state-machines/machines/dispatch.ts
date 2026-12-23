import {
  DISPATCH_STATES,
  type DispatchEwayHold,
  type DispatchState,
  type Money,
} from '@shakti/contracts';
import { fromPaise, toPaise } from '../../money/paise';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export { DISPATCH_STATES };
export type DispatchMachineState = DispatchState;
export type DispatchEvent =
  'create' | 'pick' | 'eway.record' | 'ready' | 'depart' | 'deliver' | 'arrive' | 'cancel';

export interface DispatchRecord {
  state: DispatchMachineState | null;
  /** A sale's value with GST; a transfer's is a cost the record never holds (see ewayRequired). */
  consignmentValue: Money;
  /**
   * Whether the consignment is above the e-way bill threshold, as `app.dispatch_needs_eway()`
   * answers it without the value (a transfer's value is a cost in `dispatch_costs`); null to work
   * it out from `consignmentValue`.
   */
  ewayRequired: boolean | null;
  /** The latest e-way bill's number and validity. */
  ewayBillNo: string | null;
  ewayValidFrom: Date | null;
  ewayValidUntil: Date | null;
  /** The vehicle the dispatch leaves in, when the latest e-way bill names that vehicle. */
  vehicleNo: string | null;
  /** FN1's payment gate is open: a payment due before dispatch is not in. */
  paymentGateOpen: boolean;
  /**
   * A loan gate applies to this dispatch (CRM-08), and whether the loan reached its state, as
   * `app.order_loan_gate()` answers for the order (J8's `dispatchGateFacts()`).
   */
  loanGateRequired: boolean;
  loanGateMet: boolean;
  /** The order's newest loan was turned down and is neither replaced nor waived. */
  loanRejected?: boolean;
  /**
   * DCR/ALMM serials must be validated before dispatch (a DCR scheme's project or quote, PRJ-02),
   * and whether every picked solar module passes `dcrSerialCheck()`.
   */
  dcrSerialsRequired: boolean;
  dcrSerialsValidated: boolean;
  /** What fails the DCR check, named in the refusal: reasons, items and serial numbers. */
  dcrProblems?: readonly { reason: string; itemId: string | null; serialNo: string | null }[];
  /** The "materials arrived" photo from the field app. */
  arrivalPhotoFileId: string | null;
}

export interface DispatchParams {
  reason?: string | null;
}

type G = Guard<DispatchRecord, DispatchParams>;

function present(value: string | null): boolean {
  return value !== null && value.trim().length > 0;
}

/** True when the consignment is above the threshold and so needs an e-way bill. */
export function needsEwayBill(consignmentValue: Money): boolean {
  return toPaise(consignmentValue) > WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise;
}

/** The record's fields the e-way bill check reads. */
export type EwayFacts = Pick<
  DispatchRecord,
  | 'consignmentValue'
  | 'ewayRequired'
  | 'ewayBillNo'
  | 'ewayValidFrom'
  | 'ewayValidUntil'
  | 'vehicleNo'
>;

/**
 * Why the e-way bill holds the dispatch, or undefined when it does not: the machine's gate, and
 * what the dispatch sheet names before anyone presses Send off (`readDispatchGates()`).
 */
export function ewayBillHold(record: EwayFacts, now: Date): DispatchEwayHold | undefined {
  if (!(record.ewayRequired ?? needsEwayBill(record.consignmentValue))) return undefined;
  if (!present(record.ewayBillNo) || !record.ewayValidUntil) return 'eway_bill_required';
  if (!present(record.vehicleNo)) return 'vehicle_required';
  if (record.ewayValidFrom !== null && record.ewayValidFrom.getTime() > now.getTime()) {
    return 'eway_bill_not_yet_valid';
  }
  return record.ewayValidUntil.getTime() > now.getTime() ? undefined : 'eway_bill_expired';
}

const ewayGate: G = {
  description: `e-way bill gate: above ₹${fromPaise(WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise)} consignment value, the latest e-way bill is recorded, names the vehicle the dispatch leaves in and has a validity begun and not yet passed (\`app.dispatch_gate()\` checks it again)`,
  check: (record, { now }) => {
    const reason = ewayBillHold(record, now);
    return reason === undefined ? undefined : { code: 'conflict', reason };
  },
};

const paymentGate: G = {
  description:
    'no payment due before dispatch is outstanding (FN1, `app.order_dispatch_payment_gate()`)',
  check: (record) =>
    record.paymentGateOpen ? { code: 'conflict', reason: 'payment_milestone_open' } : undefined,
};

const loanGate: G = {
  description:
    "a delivery or a collection waits until the order's loan reaches its configured state, and while a turned-down loan is neither replaced nor waived (CRM-08, `app.order_loan_gate()`; no answer waits)",
  check: (record) =>
    record.loanGateRequired && !record.loanGateMet
      ? { code: 'conflict', reason: record.loanRejected ? 'loan_rejected' : 'loan_gate_pending' }
      : undefined,
};

const dcrSerials: G = {
  description:
    "where the order's project (else its quote) is under a DCR scheme, every picked solar module is a DCR item with its ALMM reference, tracked by serial, each serial with its DCR certificate number (PRJ-02, `dcrSerialCheck()`)",
  check: (record) =>
    record.dcrSerialsRequired && !record.dcrSerialsValidated
      ? {
          code: 'conflict',
          reason: 'dcr_serials_unvalidated',
          details: {
            problems: (record.dcrProblems ?? []).map((p) => ({
              reason: p.reason,
              itemId: p.itemId,
              serialNo: p.serialNo,
            })),
          },
        }
      : undefined,
};

const arrivalPhoto: G = {
  description: 'the "materials arrived" photo is recorded',
  check: (record) =>
    record.arrivalPhotoFileId === null
      ? { code: 'validation_failed', reason: 'arrival_photo_missing' }
      : undefined,
};

const ewayEffect = {
  key: 'record_eway',
  description:
    "a new `eway_bills` row with the number, validity and vehicle (append-only: an extension is a new row, and the dispatch reads the latest); the bill's vehicle becomes the dispatch's",
};

/** Dispatch with the e-way bill gate (BLUEPRINT §8.4, PRD INV-05). */
export const dispatchMachine = defineMachine<
  DispatchMachineState,
  DispatchEvent,
  DispatchRecord,
  DispatchParams
>({
  name: 'dispatch',
  title: 'Dispatch',
  summary:
    '`dispatches.state`. One consignment of a sales order from one hub; a split dispatch is several rows.',
  sources: [
    'BLUEPRINT §8.4, §19 item 2',
    'PRD INV-05, CRM-08, PRJ-02',
    'DATABASE §6.5 `dispatches`',
  ],
  states: DISPATCH_STATES,
  stored: { table: 'dispatches', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  initial: 'draft',
  terminal: ['delivered', 'cancelled'],
  transitions: [
    {
      from: 'new',
      event: 'create',
      to: 'draft',
      permission: 'inventory.dispatch.write',
      note: 'Against a confirmed or partially dispatched sales order, from its active reservations in one hub; or a transfer between two hubs, with no order.',
    },
    {
      from: ['draft'],
      event: 'pick',
      to: 'draft',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      effects: [
        {
          key: 'pick',
          description:
            "the order line's reservations become `picked` and their stock moves to the hub's dispatch bin (`pick`); a transfer picks the hub's free stock",
        },
      ],
      note: 'D2: picked by scan, a serial only from a reservation of its order line.',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'eway.record',
      to: 'draft',
      permission: 'inventory.eway.write',
      effects: [ewayEffect],
      note: 'Accounts generates the e-way bill in Tally or on the portal and enters it here.',
      proposed: true,
    },
    {
      from: ['ready'],
      event: 'eway.record',
      to: 'ready',
      permission: 'inventory.eway.write',
      effects: [ewayEffect],
      proposed: true,
    },
    {
      from: ['in_transit'],
      event: 'eway.record',
      to: 'in_transit',
      permission: 'inventory.eway.write',
      effects: [ewayEffect],
      note: 'An extension when the validity would lapse in transit.',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'ready',
      to: 'ready',
      permission: 'inventory.dispatch.write',
      emits: 'print.document.requested',
      note: 'Picked and packed; the challan can print.',
      proposed: true,
    },
    {
      from: ['ready'],
      event: 'depart',
      to: 'in_transit',
      permission: 'inventory.dispatch.write',
      emits: 'inventory.dispatch.departed',
      guard: allOf(ewayGate, paymentGate, loanGate, dcrSerials),
      effects: [
        { key: 'issue_stock', description: 'stock movements out of the hub (append-only ledger)' },
        {
          key: 'watch_eway_validity',
          description: 'alert when the e-way bill validity would lapse in transit',
        },
        { key: 'emit', description: 'event for the dispatched WhatsApp message' },
      ],
    },
    {
      from: ['in_transit'],
      event: 'deliver',
      to: 'delivered',
      permission: 'inventory.dispatch.write',
      emits: 'inventory.dispatch.delivered',
      guard: arrivalPhoto,
      effects: [
        {
          key: 'advance_order',
          description: 'fire `dispatch.partial` or `dispatch.complete` on the sales order',
        },
      ],
      note: "Question 7 (a): whoever holds `inventory.dispatch.write` records the arrival with its photo until the field app (Phase 4). A transfer arrives in the receiving hub's receiving bin and fires nothing on an order.",
    },
    {
      from: ['in_transit'],
      event: 'arrive',
      to: 'delivered',
      permission: 'inventory.dispatch.arrive',
      emits: 'inventory.dispatch.delivered',
      guard: arrivalPhoto,
      effects: [
        {
          key: 'advance_order',
          description: 'fire `dispatch.partial` or `dispatch.complete` on the sales order',
        },
      ],
      note: "F3 (phase 4 §8.4): the field engineer's `deliver`, from the app, for a delivery of their own job's order (`own`: `app.project_is_mine()`), with the photo they took at the site; never a transfer or a collection. `app.dispatch_arrive()` runs the same body as `deliver`.",
    },
    {
      from: ['draft', 'ready'],
      event: 'cancel',
      to: 'cancelled',
      permission: 'inventory.dispatch.write',
      emits: 'inventory.dispatch.cancelled',
      guard: reasonGiven(),
      effects: [{ key: 'release_pick', description: 'return picked stock to its bins' }],
    },
  ],
});
