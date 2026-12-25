import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { orderQuestion } from './order-question';
import { approvalNotes, orderActions, type OrderPowers } from './purchase-orders';

const ALL: OrderPowers = { canWrite: true, canApprove: true, canReceive: true, readsRates: true };
const WRITER: OrderPowers = { ...ALL, canApprove: false };
const READER: OrderPowers = { ...WRITER, canWrite: false };

describe('orderActions: Approve', () => {
  it('is offered on a draft nothing keeps the person from approving', () => {
    expect(orderActions('draft', ALL, null, []).approve).toBe(true);
    expect(orderActions('approved', ALL, '2026-12-23T06:00:00.000Z', []).approve).toBe(false);
    expect(orderActions('draft', WRITER, null, []).approve).toBe(false);
  });

  it('is not offered while its holds are not answered, and so no total can be named', () => {
    expect(orderActions('draft', ALL).approve).toBe(false);
    expect(approvalNotes('draft', ALL, undefined)).toEqual(['needsApprover']);
  });

  it('is not offered to the person who drafted the order, or above their limit', () => {
    expect(orderActions('draft', ALL, null, ['po_self_approval']).approve).toBe(false);
    expect(orderActions('draft', ALL, null, ['po_approval_limit']).approve).toBe(false);
    expect(orderActions('draft', ALL, null, ['po_lines_incomplete']).approve).toBe(false);
  });
});

describe('orderActions: a vendor nothing more can be ordered from', () => {
  it('leaves a draft to be cancelled only, and an order that was approved as it was', () => {
    const draft = orderActions('draft', ALL, null, [], true);
    expect(draft).toMatchObject({ approve: false, edit: false, cancel: true });
    const at = '2026-12-23T06:00:00.000Z';
    expect(orderActions('approved', ALL, at, [], true)).toEqual(
      orderActions('approved', ALL, at, []),
    );
    expect(orderActions('sent', ALL, at, [], true).receive).toBe(true);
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

describe('orderQuestion', () => {
  const AT = '2026-12-23T06:00:00.000Z';
  const draft = {
    state: 'draft',
    vendorName: 'Mewar Cables',
    totals: { grandTotal: '4480.00' },
    updatedAt: AT,
    approvalHolds: [],
  } as unknown as PurchaseOrderWithRatesDto;
  const approved = { ...draft, state: 'approved' } as PurchaseOrderWithRatesDto;

  it('names the vendor and total of the order as it was just read, and when it was written', () => {
    const question = { vendorName: 'Mewar Cables', total: '4480.00', updatedAt: AT };
    expect(orderQuestion('approve', draft)).toEqual(question);
    expect(orderQuestion('sent', approved)).toEqual(question);
  });

  it('asks nothing about an order that has moved on, or that something now holds', () => {
    expect(orderQuestion('approve', approved)).toBeUndefined();
    expect(orderQuestion('sent', draft)).toBeUndefined();
    const held = { ...draft, approvalHolds: ['po_approval_limit'] } as PurchaseOrderWithRatesDto;
    expect(orderQuestion('approve', held)).toBeUndefined();
  });

  it('names no total to a person who reads no rates', () => {
    const plain = {
      state: 'approved',
      vendorName: 'Mewar Cables',
      updatedAt: AT,
    } as PurchaseOrderDto;
    expect(orderQuestion('sent', plain)).toEqual({
      vendorName: 'Mewar Cables',
      total: null,
      updatedAt: AT,
    });
    const unread = { ...plain, state: 'draft' } as PurchaseOrderDto;
    expect(orderQuestion('approve', unread)).toBeUndefined();
  });
});

describe('the words on the approval limit', () => {
  it('say that a total at the limit needs an Executive too, as the rule does', () => {
    expect(en.errors.po_approval_limit).toContain('at or above your approval limit');
    expect(en.buying.order.band.overLimit).toContain('at or above your approval limit');
  });
});

describe('the words of a draft made because stock runs low', () => {
  it('name on the list the act the order’s own page has', () => {
    const { work, order } = en.buying;
    expect(work.addRates).toBe(order.band.addRates);
    expect(order.band.ratesNote).toContain('approved');
    expect(work.ranLow).not.toContain('send it for approval');
  });
});
