import { SERIAL_STATES, type SerialState } from '@shakti/contracts';
import { defineMachine, type Guard } from '../define-machine';

export type { SerialState };
export type SerialEvent =
  | 'stock_in'
  | 'transfer'
  | 'scrap'
  | 'reinstate'
  | 'reserve'
  | 'release'
  | 'pick'
  | 'unpick'
  | 'depart'
  | 'transfer_out'
  | 'arrive'
  | 'deliver'
  | 'replace'
  | 'return_customer'
  | 'return_faulty'
  | 'repair'
  | 'rma_raise'
  | 'supplier_return'
  | 'supplier_return_held'
  | 'settle'
  | 'leftover'
  | 'reuse';

export interface SerialRecord {
  state: SerialState | null;
  /** The bin the serial is in, or null once it has left the company's stock. */
  binId: string | null;
}

export interface SerialParams {
  /** The bin the movement takes the serial from. */
  fromBinId?: string | null;
}

type G = Guard<SerialRecord, SerialParams>;

const inFromBin: G = {
  description: 'the serial is in the bin the movement takes it from',
  check: (record, { params }) =>
    params.fromBinId !== undefined && params.fromBinId !== null && record.binId === params.fromBinId
      ? undefined
      : { code: 'conflict', reason: 'stock_serial_not_in_bin' },
};

/** Later slices fire these; each names its slice. */
const later = (slice: string, what: string) => `${slice}: ${what}.`;

/**
 * A serial of a serial-tracked item (docs/03-roadmap-appendix/phase3.md §5). The ledger's definer
 * `app.stock_move()` keeps `serials.state` and `bin_id` in step with each movement; the commands
 * fire the event first, so a move the machine does not have is refused before the definer runs.
 */
export const serialMachine = defineMachine<SerialState, SerialEvent, SerialRecord, SerialParams>({
  name: 'serial',
  title: 'Serial',
  summary:
    "`serials.state`, kept with `serials.bin_id` by the ledger's definer `app.stock_move()` as each movement posts. One serial moves per movement; a serial is in one bin while the company holds it and in none once it has left. R3's installed-base import enters a serial sold before go-live directly as `with_customer`, with no movement.",
  sources: [
    'docs/03-roadmap-appendix/phase3.md §5, §6.2',
    'BLUEPRINT §8.4',
    'PRD INV-02, INV-08',
    'DATABASE §6.5 `serials`',
  ],
  states: SERIAL_STATES,
  stored: { table: 'serials', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  initial: 'in_stock',
  terminal: [],
  stateNotes: {
    in_stock: 'In a bin of a hub, free or held.',
    reserved: 'Set aside for an order line (H2).',
    picked: "Moved to the hub's dispatch bin for a dispatch (D2).",
    in_transit: 'Left the hub on a delivery or a collection, until it is delivered (D2).',
    with_customer: 'Delivered; its warranty runs from the delivery (D2, R3).',
    faulty: 'Back from a customer as a fault, in quarantine (R3).',
    with_supplier: 'Sent to the supplier under their warranty or returned to them (R3, R2).',
    scrapped:
      'Written off by an adjustment, damage or a count; a reversal or a later find brings it back.',
  },
  transitions: [
    {
      from: 'new',
      event: 'stock_in',
      to: 'in_stock',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      note: 'Opening stock or an adjustment gain of a new serial number (H1); a goods receipt (U2).',
      effects: [{ key: 'create_serial', description: 'the serial enters the bin of its movement' }],
    },
    {
      from: ['in_stock'],
      event: 'transfer',
      to: 'in_stock',
      permission: 'inventory.stock.move',
      scope: 'entity',
      guard: inFromBin,
      note: "Moved between two bins of a hub, or back by the reversal of such a move (H1); a transfer's arrival from the transit hub's bin into the receiving hub's receiving bin (D2).",
      effects: [{ key: 'move_bin', description: "the serial's bin becomes the movement's" }],
    },
    {
      from: ['in_stock', 'faulty'],
      event: 'scrap',
      to: 'scrapped',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      guard: inFromBin,
      note: 'An adjustment loss, damage or a count loss, or the reversal of the movement that brought it in (H1); a returned serial written off from quarantine (`return_customer` out, R3 and R2); a leftover written off out of a surplus bin (`damage`, R2).',
      effects: [{ key: 'clear_bin', description: 'the serial leaves its bin' }],
    },
    {
      from: ['scrapped'],
      event: 'reinstate',
      to: 'in_stock',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      note: 'An adjustment gain or a count of the same serial number, or the reversal of the loss (H1).',
      effects: [{ key: 'move_bin', description: "the serial's bin becomes the movement's" }],
    },
    {
      from: ['in_stock'],
      event: 'reserve',
      to: 'reserved',
      permission: 'sales.order.confirm',
      system: true,
      proposed: true,
      note: later('H2', 'confirming an order, or the backorder fill, sets the serial aside'),
    },
    {
      from: ['reserved'],
      event: 'release',
      to: 'in_stock',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      system: true,
      proposed: true,
      note: later('H2', 'a released or lapsed reservation frees the serial'),
    },
    {
      from: ['in_stock', 'reserved'],
      event: 'pick',
      to: 'picked',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later('D2', 'picked by scan into the dispatch bin'),
    },
    {
      from: ['picked'],
      event: 'unpick',
      to: 'in_stock',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later('D2', 'a cancelled dispatch puts picked stock back'),
    },
    {
      from: ['picked'],
      event: 'depart',
      to: 'in_transit',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later('D2', 'a delivery or a collection departs through the e-way bill gate (`issue`)'),
    },
    {
      from: ['picked'],
      event: 'transfer_out',
      to: 'in_stock',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'D2',
        "a transfer departs into the transit hub's bin for the pair (`issue`), in stock there until it arrives",
      ),
    },
    {
      from: ['in_transit'],
      event: 'arrive',
      to: 'in_stock',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: 'Not fired: a transfer stays in stock through the transit hub (`transfer_out`), and arrives by `transfer`.',
    },
    {
      from: ['in_transit'],
      event: 'deliver',
      to: 'with_customer',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later('D2', 'delivered with the arrival photo; the warranty runs from today'),
    },
    {
      from: ['in_stock'],
      event: 'replace',
      to: 'with_customer',
      permission: 'inventory.stock.move',
      scope: 'entity',
      proposed: true,
      note: later('R3', 'issued from stock as a warranty replacement'),
    },
    {
      from: ['with_customer'],
      event: 'return_customer',
      to: 'faulty',
      permission: 'inventory.warranty.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'R2',
        "a customer return received into the hub's quarantine bin on R3's `return_customer` row, until the Inventory Manager decides",
      ),
    },
    {
      from: ['with_customer'],
      event: 'return_faulty',
      to: 'faulty',
      permission: 'inventory.warranty.write',
      scope: 'entity',
      proposed: true,
      note: later('R3', 'the failed serial of a claim comes back into quarantine'),
    },
    {
      from: ['faulty'],
      event: 'repair',
      to: 'in_stock',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      proposed: true,
      note: later(
        'R3 and R2',
        'found sound and moved back to storage (`return_customer` transfer out of quarantine; it loses its customer)',
      ),
    },
    {
      from: ['faulty'],
      event: 'rma_raise',
      to: 'with_supplier',
      permission: 'procurement.po.write',
      scope: 'entity',
      proposed: true,
      note: later('R3', 'sent to the supplier under their warranty'),
    },
    {
      from: ['in_stock'],
      event: 'supplier_return',
      to: 'faulty',
      permission: 'procurement.po.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'R2',
        "returned to the supplier against its receipt: set aside into the hub's quarantine bin (`return_supplier` transfer), then sent by R3's `return_supplier` out row (`rma_raise`'s path) in the same batch",
      ),
    },
    {
      from: ['in_stock'],
      event: 'supplier_return_held',
      to: 'with_supplier',
      permission: 'procurement.po.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'R2',
        "received into a quarantine bin of the hub (dead on arrival) and returned to the supplier against its receipt from where it is, by R3's `return_supplier` out row, which R2 opens to `in_stock` too",
      ),
    },
    {
      from: ['with_supplier'],
      event: 'settle',
      to: 'scrapped',
      permission: 'procurement.grn.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'R3',
        "the supplier's credit or replacement settles it; a replacement is a new serial",
      ),
    },
    {
      from: ['with_customer', 'scrapped'],
      event: 'leftover',
      to: 'in_stock',
      permission: 'inventory.stock.adjust',
      scope: 'entity',
      proposed: true,
      note: later(
        'R2',
        "a delivered serial back as a leftover, or a returned one written off and kept, into the hub's surplus bin at zero value (`surplus_in`); it loses its customer",
      ),
    },
    {
      from: ['in_stock'],
      event: 'reuse',
      to: 'in_transit',
      permission: 'inventory.dispatch.write',
      scope: 'entity',
      proposed: true,
      note: later(
        'R2',
        'a leftover held for a dispatch leaves with it at zero value, straight out of the surplus bin (`surplus_out`)',
      ),
    },
  ],
});
