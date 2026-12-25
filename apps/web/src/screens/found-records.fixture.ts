import type { RecordSearchDto } from '@shakti/contracts';

/** The id of the fixture's nth record. */
export const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/** One answer of the search that holds a record of every kind, for the tests. */
export const FOUND: RecordSearchDto = {
  customers: [
    { id: id(1), entityId: 2, name: 'Ramesh Patil', type: 'farm', village: 'Ozar' },
    { id: id(2), entityId: 1, name: 'Shri Ramesh Pumps', type: 'dealer', village: null },
  ],
  quotes: [
    {
      id: id(4),
      entityId: 2,
      quoteNo: 'SMP/Q/2026-27/0012',
      customerName: 'Ramesh Patil',
      state: 'sent',
    },
  ],
  orders: [
    {
      id: id(5),
      entityId: 1,
      soNo: 'SS/SO/2026-27/0042',
      customerName: 'Ramesh Traders',
      state: 'confirmed',
    },
  ],
  projects: [
    {
      id: id(7),
      entityId: 1,
      projectNo: 'SS/PRJ/2026-27/0007',
      customerName: 'Ramesh Traders',
      state: 'active',
    },
  ],
  dispatches: [
    {
      id: id(8),
      entityId: 1,
      dispatchNo: 42,
      challanNo: 'SS/DC/2026-27/0009',
      customerName: 'Ramesh Traders',
      state: 'ready',
    },
  ],
  purchaseOrders: [
    {
      id: id(9),
      entityId: 1,
      poNo: 'SS/PO/2026-27/0003',
      vendorName: 'Ramesh Cables',
      state: 'draft',
    },
  ],
  vendors: [{ id: id(10), name: 'Cables by Ramesh', city: 'Jaipur' }],
  serials: [
    {
      id: id(6),
      entityId: 3,
      serialNo: 'KSB2026A0417',
      sku: 'PMP-5HP',
      itemName: 'Submersible pump 5 HP',
      state: 'in_stock',
    },
  ],
  people: [{ id: id(3), displayName: 'Ramesh Kale', email: 'ramesh.kale@shakti.test' }],
  staff: [{ id: id(11), entityId: 1, name: 'Kale Ramesh', office: null }],
};
