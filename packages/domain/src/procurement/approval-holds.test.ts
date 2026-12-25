import type { Principal } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  PO_APPROVAL_LIMIT_PAISE,
  type PurchaseOrderRecord,
} from '../state-machines/machines/purchase-order';
import { approvalHolds } from './approval-holds';

const NOW = new Date('2026-12-23T06:00:00.000Z');
const person = (id: string, roleKey: string) => ({ id, roleKey }) as unknown as Principal;
const manager = person('manager', 'inventory_manager');
const executive = person('executive', 'executive');

const DRAFT: PurchaseOrderRecord = {
  state: 'draft',
  lineCount: 2,
  linesComplete: true,
  grandTotalPaise: 100_000n,
  vendorActive: true,
  draftedBy: 'somebody',
};
const holds = (over: Partial<PurchaseOrderRecord>, principal = manager) =>
  approvalHolds({ ...DRAFT, ...over }, principal, NOW);

describe('approvalHolds()', () => {
  it('names nothing on a draft the person may approve, or on an order past its draft', () => {
    expect(holds({})).toEqual([]);
    expect(holds({ state: 'approved', draftedBy: 'manager', linesComplete: false })).toEqual([]);
  });

  it('names the person’s own draft and a total at their limit, both when both hold', () => {
    expect(holds({ draftedBy: 'manager' })).toEqual(['po_self_approval']);
    expect(holds({ grandTotalPaise: PO_APPROVAL_LIMIT_PAISE })).toEqual(['po_approval_limit']);
    expect(holds({ draftedBy: 'manager', grandTotalPaise: PO_APPROVAL_LIMIT_PAISE })).toEqual([
      'po_self_approval',
      'po_approval_limit',
    ]);
  });

  it('lets an Executive approve their own draft at any total', () => {
    const own = { draftedBy: 'executive', grandTotalPaise: PO_APPROVAL_LIMIT_PAISE * 5n };
    expect(holds(own, executive)).toEqual([]);
  });

  it('names a vendor who was archived before all else, to an Executive too', () => {
    const inactive = 'purchase_order_vendor_inactive';
    expect(holds({ vendorActive: false }, executive)).toEqual([inactive]);
    expect(holds({ vendorActive: false, draftedBy: 'manager' })).toEqual([
      inactive,
      'po_self_approval',
    ]);
    expect(holds({ state: 'approved', vendorActive: false })).toEqual([]);
  });

  it('names the lines first, and the rest with them', () => {
    const unpriced = { linesComplete: false, grandTotalPaise: null };
    expect(holds(unpriced, executive)).toEqual(['po_lines_incomplete']);
    expect(holds({ ...unpriced, draftedBy: 'manager' })).toEqual([
      'po_lines_incomplete',
      'po_self_approval',
    ]);
    expect(holds({ ...unpriced, lineCount: 0 })).toEqual(['po_lines_incomplete']);
  });
});
