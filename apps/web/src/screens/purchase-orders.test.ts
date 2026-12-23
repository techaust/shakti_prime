import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { approvalNotes, orderActions, type OrderPowers } from './purchase-orders';

const ALL: OrderPowers = { canWrite: true, canApprove: true, canReceive: true, readsRates: true };
const WRITER: OrderPowers = { ...ALL, canApprove: false };
const READER: OrderPowers = { ...WRITER, canWrite: false };

describe('orderActions: Approve', () => {
  it('is offered on a draft nothing keeps the person from approving', () => {
    expect(orderActions('draft', ALL).approve).toBe(true);
    expect(orderActions('approved', ALL, '2026-12-23T06:00:00.000Z').approve).toBe(false);
    expect(orderActions('draft', WRITER).approve).toBe(false);
  });

  it('is not offered to the person who drafted the order, or above their limit', () => {
    expect(orderActions('draft', ALL, null, ['po_self_approval']).approve).toBe(false);
    expect(orderActions('draft', ALL, null, ['po_approval_limit']).approve).toBe(false);
    expect(orderActions('draft', ALL, null, ['po_lines_incomplete']).approve).toBe(false);
  });
});

describe('approvalNotes', () => {
  it('says who can approve a draft its own drafter may not', () => {
    expect(approvalNotes('draft', ALL, ['po_self_approval'])).toEqual(['needsOther']);
    expect(approvalNotes('draft', ALL, ['po_self_approval', 'po_approval_limit'])).toEqual([
      'needsExecutive',
    ]);
    expect(approvalNotes('draft', ALL, ['po_lines_incomplete', 'po_self_approval'])).toEqual([
      'needsRates',
      'needsOther',
    ]);
  });

  it('tells a writer who approves nothing that someone else does, and a reader nothing', () => {
    expect(approvalNotes('draft', WRITER, [])).toEqual(['needsApprover']);
    expect(approvalNotes('draft', READER, [])).toEqual([]);
    expect(approvalNotes('draft', ALL, [])).toEqual([]);
    expect(approvalNotes('approved', WRITER, [])).toEqual([]);
  });
});

describe('the reorder card’s words', () => {
  it('name an action the order’s sheet has', () => {
    const words = en.procurement.orders.alertsIntro;
    expect(words).toContain(en.procurement.orderActions.edit);
    expect(words).not.toContain('send it for approval');
  });
});
