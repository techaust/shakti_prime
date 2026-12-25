import { DISPATCH_GATE_HOLDS } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import type { DispatchRecord } from '../state-machines/machines/dispatch';
import { departureHolds } from './departure-holds';

const NOW = new Date('2026-12-23T06:00:00.000Z');
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

/** A ready dispatch nothing keeps back. */
const FREE: DispatchRecord = {
  state: 'ready',
  consignmentValue: '49000.00',
  ewayRequired: false,
  ewayBillNo: null,
  ewayValidFrom: null,
  ewayValidUntil: null,
  vehicleNo: null,
  paymentGateOpen: false,
  loanGateRequired: false,
  loanGateMet: false,
  loanRejected: false,
  dcrSerialsRequired: false,
  dcrSerialsValidated: false,
  dcrProblems: [],
  arrivalPhotoFileId: null,
};

const BILL: Partial<DispatchRecord> = {
  ewayRequired: true,
  ewayBillNo: '281234567890',
  ewayValidFrom: later(-1),
  ewayValidUntil: later(24),
  vehicleNo: 'RJ14AB1234',
};

describe('departureHolds()', () => {
  it('names nothing for a dispatch its gate lets go', () => {
    expect(departureHolds(FREE, NOW)).toEqual([]);
    expect(departureHolds({ ...FREE, ...BILL }, NOW)).toEqual([]);
    expect(
      departureHolds(
        {
          ...FREE,
          loanGateRequired: true,
          loanGateMet: true,
          dcrSerialsRequired: true,
          dcrSerialsValidated: true,
        },
        NOW,
      ),
    ).toEqual([]);
  });

  it('names every hold at once, in the order the gate asks', () => {
    expect(
      departureHolds(
        {
          ...FREE,
          ewayRequired: true,
          paymentGateOpen: true,
          loanGateRequired: true,
          dcrSerialsRequired: true,
        },
        NOW,
      ),
    ).toEqual([
      'eway_bill_required',
      'payment_milestone_open',
      'loan_gate_pending',
      'dcr_serials_unvalidated',
    ]);
  });

  it('tells one e-way bill problem from another, to the minute it lapses', () => {
    const bill = (part: Partial<DispatchRecord>) =>
      departureHolds({ ...FREE, ...BILL, ...part }, NOW);
    expect(bill({ vehicleNo: null })).toEqual(['vehicle_required']);
    expect(bill({ ewayValidFrom: later(1) })).toEqual(['eway_bill_not_yet_valid']);
    expect(bill({ ewayValidUntil: NOW })).toEqual(['eway_bill_expired']);
    expect(bill({ ewayValidUntil: new Date(NOW.getTime() + 1) })).toEqual([]);
  });

  it('tells a turned-down loan from one still waiting', () => {
    expect(departureHolds({ ...FREE, loanGateRequired: true, loanRejected: true }, NOW)).toEqual([
      'loan_rejected',
    ]);
  });

  it('knows every reason the gate refuses with', () => {
    const cases: Partial<DispatchRecord>[] = [
      { ewayRequired: true },
      { ...BILL, vehicleNo: null },
      { ...BILL, ewayValidFrom: later(1) },
      { ...BILL, ewayValidUntil: later(-1) },
      { paymentGateOpen: true },
      { loanGateRequired: true },
      { loanGateRequired: true, loanRejected: true },
      { dcrSerialsRequired: true },
    ];
    expect(cases.flatMap((c) => departureHolds({ ...FREE, ...c }, NOW))).toEqual([
      ...DISPATCH_GATE_HOLDS,
    ]);
  });
});
