import { RETURN_STATES, type ReturnKind, type ReturnState } from '@shakti/contracts';
import { defineMachine, reasonGiven, type Guard } from '../define-machine';

export type StockReturnEvent =
  'create' | 'update' | 'receive' | 'dispose' | 'close' | 'send' | 'cancel';

export interface StockReturnRecord {
  state: ReturnState | null;
  kind: ReturnKind;
  /** What is still undecided of a received customer return, after this decision. */
  undecidedAfter: number;
}

export interface StockReturnParams {
  reason?: string | null;
}

type G = Guard<StockReturnRecord, StockReturnParams>;

const customer: G = {
  description: 'a customer return',
  check: (record) =>
    record.kind === 'customer'
      ? undefined
      : { code: 'conflict', reason: 'stock_return_transition_not_allowed' },
};

const supplier: G = {
  description: 'a supplier return',
  check: (record) =>
    record.kind === 'supplier'
      ? undefined
      : { code: 'conflict', reason: 'stock_return_transition_not_allowed' },
};

const somethingLeft: G = {
  description: 'part of a line is still undecided after this decision',
  check: (record) =>
    record.undecidedAfter > 0
      ? undefined
      : { code: 'conflict', reason: 'stock_return_transition_not_allowed' },
};

const allDecided: G = {
  description: 'every line is decided with this decision',
  check: (record) =>
    record.undecidedAfter === 0
      ? undefined
      : { code: 'conflict', reason: 'stock_return_transition_not_allowed' },
};

const BY_KIND =
  '`inventory.stock.adjust` for a customer return, `procurement.grn.write` for a supplier return, named by the input';

/**
 * A return after dispatch or after receipt (R2, docs/03-roadmap-appendix/phase3.md §9.1, BLUEPRINT
 * §16): a customer return `draft` → `received` (into the hub's quarantine bin) → `closed` (every
 * line decided); a supplier return `draft` → `sent`; `cancelled` from `draft`.
 */
export const stockReturnMachine = defineMachine<
  ReturnState,
  StockReturnEvent,
  StockReturnRecord,
  StockReturnParams
>({
  name: 'stock_return',
  title: 'Stock return',
  summary:
    '`stock_returns.state`. Goods back from a customer after a delivered dispatch, or sent back to the supplier from a posted receipt; written only by the return definers.',
  sources: [
    'docs/03-roadmap-appendix/phase3.md §9.1',
    'BLUEPRINT §16 (cancellation after dispatch)',
    'PRD INV-06',
  ],
  states: RETURN_STATES,
  initial: 'draft',
  terminal: ['closed', 'sent', 'cancelled'],
  stored: { table: 'stock_returns', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  stateNotes: {
    draft: 'Lines and serials chosen; nothing has moved.',
    received: "A customer's goods are in the hub's quarantine bin, each line awaiting a decision.",
    closed:
      'Every line of a customer return is decided: to storage, to leftover stock or written off.',
    sent: 'The goods left for the supplier; the purchase order is partly received again.',
  },
  transitions: [
    {
      from: 'new',
      event: 'create',
      to: 'draft',
      permission: null,
      permissionByInput: BY_KIND,
      note: 'A customer return from a delivered delivery or collection of an order partly or wholly dispatched, invoiced or closed, up to what each line left with the customer; a supplier return from a posted receipt whose purchase order is not closed, up to what each line brought in. Numbered per company from 1 with no gaps.',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'update',
      to: 'draft',
      permission: null,
      permissionByInput: BY_KIND,
      note: 'The reason and the lines of a draft.',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'receive',
      to: 'received',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      guard: customer,
      emits: 'inventory.return.received',
      effects: [
        {
          key: 'quarantine',
          description:
            "what left at a cost by `return_customer` into the hub's quarantine bin at the unit cost its issue left with (serials `faulty`; the ledger also asks `inventory.warranty.write`); what left as leftover stock by `surplus_in` at zero into the hub's surplus bin, decided to leftover stock at once",
        },
        {
          key: 'order_return',
          description:
            "the order's delivered quantity falls; each line is answered: sent again, so it is back on order, queued now, or credited, which ends that part of the order (`reservation_needs.qty_ended`) and tells Accounts to write a credit note; the sales order's `return`, `return_all` or `return_credited` fires, or none where an invoiced order's goods are credited",
        },
      ],
      proposed: true,
    },
    {
      from: ['received'],
      event: 'dispose',
      to: 'received',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      guard: somethingLeft,
      effects: [
        {
          key: 'decide',
          description:
            'part of a line to a storage bin (`return_customer` transfer), to leftover stock (a write-off and `surplus_in` at zero) or written off with a reason (`return_customer` out)',
        },
      ],
      proposed: true,
    },
    {
      from: ['received'],
      event: 'close',
      to: 'closed',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      guard: allDecided,
      emits: 'inventory.return.closed',
      note: 'Fired by the decision that leaves nothing undecided, or by a receipt that brings everything back as leftover stock.',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'send',
      to: 'sent',
      permission: 'procurement.grn.write',
      scope: 'entity',
      guard: supplier,
      emits: 'inventory.return.sent',
      effects: [
        {
          key: 'issue_supplier',
          description:
            "serials set aside into the hub's quarantine bin and sent (`return_supplier`), untracked stock straight out of its bin, at the moving average; the ledger also asks `procurement.po.write`",
        },
        {
          key: 'unreceive',
          description:
            "each purchase order line's received quantity falls by what went back; the purchase order's `return_goods` fires",
        },
      ],
      note: 'Above the e-way bill threshold, the e-way bill, the vehicle and a validity not passed (the lead, 01-12-2026, point 12 (b)).',
      proposed: true,
    },
    {
      from: ['draft'],
      event: 'cancel',
      to: 'cancelled',
      permission: null,
      permissionByInput: BY_KIND,
      guard: reasonGiven(),
      emits: 'inventory.return.cancelled',
      proposed: true,
    },
  ],
});
