// The papers the print tests make, each kind in every state a reader can meet: an ordinary one, one
// of many pages, the longest names the records allow, a company and a customer with nothing
// recorded, and a cancelled one. The records are what the print definers answer, and the amounts are
// worked out by the tax engine itself, so a figure on a paper here is one the product would print.
// Used by the figures' test and by the seed for the journeys (`e2e/setup/print-pages.ts`); never on
// a document. The names, places and numbers are made up, and the rates are the golden set's.
import type {
  ChallanForPrint,
  CompositeRuleRow,
  DiscomPackForPrint,
  PurchaseOrderDto,
  PurchaseOrderWithRatesDto,
  TaxRateRow,
} from '@shakti/contracts';
import {
  computeDocument,
  computeLine,
  placeOfSupply,
  type ProformaForPrint,
  type PurchaseOrderPrintData,
  type QuoteForPrint,
} from '@shakti/domain';
import { renderChallan } from '../challan-template';
import type { CompanyPrint, PrintImage } from '../company';
import { renderDiscomPack } from '../discom-pack-template';
import { proformaPrintOf, quotePrintOf } from '../documents';
import { renderHandoverKit } from '../handover-kit-template';
import { renderLetterheadProof } from '../letterhead-proof-template';
import { renderProforma } from '../proforma-template';
import { renderPurchaseOrder } from '../purchase-order-template';
import { renderQuote, type PrintDocument } from '../quote-template';
import { renderStockCountSheet, type StockCountPrint } from '../stock-count-template';
import { fixtureDiscomPack } from './discom-pack';
import { spikeCompany, spikeHandoverKit } from './spike-documents';

const ID = '01a21e74-1abf-762f-8c91-ae74e2aa2280';
const TODAY = '2026-12-05';
const UPI = 'agrosolarhub@sbi';

/** Words to the length a record allows, ending in a letter that shows whether the end was cut. */
const long = (
  length: number,
  words = 'Solar pump controller with remote monitoring and dry run guard ',
) => words.repeat(Math.ceil(length / words.length)).slice(0, length - 1) + 'Z';

/** How well a company's own record is filled in. */
type Company = 'full' | 'bare' | 'longest' | 'letterhead';

export interface PaperImages {
  logo: PrintImage;
  letterhead: PrintImage;
  photo: PrintImage;
}

function companyOf(kind: Company, images: PaperImages): CompanyPrint {
  const known: CompanyPrint = {
    ...spikeCompany(),
    phone: '+91 98123 45678',
    email: 'office@agrosolarhub.in',
    website: 'agrosolarhub.in',
  };
  switch (kind) {
    case 'full':
      return known;
    case 'letterhead':
      return { ...known, logo: images.logo, letterhead: images.letterhead };
    case 'bare':
      return {
        ...spikeCompany(),
        addressLines: [],
        gstin: null,
        bank: null,
      };
    case 'longest':
      return {
        ...known,
        legalName: long(80, 'Agro Solar Hub and Irrigation Works of Rajasthan '),
        brandName: long(80, 'Agro Solar Hub and Irrigation Works of Rajasthan '),
        addressLines: [
          long(120, 'Plot 14, Sitapura Industrial Area, behind the water tank, '),
          long(120, 'Ground floor, Tonk Road, near the railway crossing, '),
          'Jaipur, Rajasthan 302022',
        ],
        bank: {
          bankName: long(80, 'Rajasthan Marudhara Gramin Bank '),
          accountNumber: '321456987103214569',
          ifsc: 'SBIN0011528',
          branch: long(80, 'Sitapura Industrial Area, Jaipur '),
        },
      };
  }
}

interface Sold {
  sku: string;
  description: string;
  hsn: string;
  unit: 'nos' | 'set' | 'metre' | 'hour';
  qty: string;
  price: string;
  /** A GST rate, or `solar`: the works contract's split, 70 % goods and 30 % services. */
  gst: '5.00' | '12.00' | '18.00' | 'solar';
}

/** The seven lines of an ordinary solar pump order. */
const SEVEN: Sold[] = [
  {
    sku: 'SMP-SUB-050-3PH',
    description: 'Solar pump set, 5 HP submersible',
    hsn: '8413',
    unit: 'set',
    qty: '1.000',
    price: '124000.00',
    gst: '5.00',
  },
  {
    sku: 'PNL-540-MONO',
    description: 'Solar panels, 540 Wp mono PERC',
    hsn: '8541',
    unit: 'nos',
    qty: '9.000',
    price: '12400.00',
    gst: '5.00',
  },
  {
    sku: 'ASH-PC-050',
    description: 'Pump controller with remote monitoring',
    hsn: '8504',
    unit: 'nos',
    qty: '1.000',
    price: '28500.00',
    gst: '18.00',
  },
  {
    sku: 'STR-GI-09',
    description: 'Module mounting structure',
    hsn: '7308',
    unit: 'set',
    qty: '1.000',
    price: '22400.00',
    gst: '18.00',
  },
  {
    sku: 'CBL-DC-4',
    description: 'DC cable, 4 sq mm',
    hsn: '8544',
    unit: 'metre',
    qty: '62.500',
    price: '61.35',
    gst: '18.00',
  },
  {
    sku: 'ETH-KIT-1',
    description: 'Earthing kit',
    hsn: '8535',
    unit: 'set',
    qty: '1.000',
    price: '4800.00',
    gst: '18.00',
  },
  {
    sku: 'INST-PUMP',
    description: 'Installation and commissioning',
    hsn: '9954',
    unit: 'nos',
    qty: '1.000',
    price: '15000.00',
    gst: '18.00',
  },
];

/** The works contract of a home's rooftop system, taxed by its split. */
const ROOFTOP: Sold = {
  sku: 'KIT-RT-3KW',
  description: 'Rooftop solar system, 3 kW, supplied and installed',
  hsn: '8541',
  unit: 'set',
  qty: '1.000',
  price: '180000.55',
  gst: 'solar',
};

const many = (count: number): Sold[] =>
  Array.from({ length: count }, (_, i) => {
    const line = [...SEVEN, ROOFTOP][i % 8] ?? ROOFTOP;
    return { ...line, sku: `${line.sku}-${String(i + 1)}`, gst: i % 8 === 2 ? '12.00' : line.gst };
  });

const rate = (ratePct: string): TaxRateRow => ({
  id: ID,
  hsn: '8413',
  itemId: null,
  ratePct,
  effectiveFrom: '2025-04-01',
  effectiveTo: null,
});
const SPLIT: CompositeRuleRow = {
  id: ID,
  segment: 'residential_rooftop',
  goodsSharePct: '70.00',
  servicesSharePct: '30.00',
  goodsRatePct: '12.00',
  servicesRatePct: '18.00',
  effectiveFrom: '2025-04-01',
  effectiveTo: null,
};

/** The lines and totals a document of `sold` holds, taxed by the engine within or across states. */
function taxed(sold: readonly Sold[], supply: 'intra' | 'inter') {
  const place = placeOfSupply({
    siteStateCode: supply === 'intra' ? '08' : '24',
    accountGstin: null,
    entityStateCode: '08',
  });
  const computed = sold.map((line) =>
    computeLine({
      qty: line.qty,
      unitPrice: line.price,
      rate: line.gst === 'solar' ? null : rate(line.gst),
      composite: line.gst === 'solar' ? SPLIT : null,
      supply: place,
    }),
  );
  const totals = computeDocument(computed);
  return {
    placeOfSupplyState: place.stateCode,
    supplyKind: place.kind,
    subtotal: totals.subtotal,
    cgst: totals.cgst,
    sgst: totals.sgst,
    igst: totals.igst,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    lines: sold.map((line, i) => ({
      position: i + 1,
      sku: line.sku,
      description: line.description,
      unit: line.unit,
      qty: line.qty,
      unitPrice: line.price,
      hsn: line.hsn,
      taxRatePct: line.gst === 'solar' ? null : line.gst,
      goodsRatePct: line.gst === 'solar' ? SPLIT.goodsRatePct : null,
      servicesRatePct: line.gst === 'solar' ? SPLIT.servicesRatePct : null,
      taxableValue: computed[i]?.taxableValue ?? '0.00',
      cgst: computed[i]?.cgst ?? '0.00',
      sgst: computed[i]?.sgst ?? '0.00',
      igst: computed[i]?.igst ?? '0.00',
    })),
  };
}

const SITE = {
  address: null,
  village: 'Village Morija',
  tehsil: 'Chomu',
  district: 'Jaipur',
  pin: '303702',
};
const LONG_SITE = {
  address: long(200, 'Khasra 214, on the canal road beyond the old temple, '),
  village: long(80, 'Rampura Khurd '),
  tehsil: long(80, 'Chomu Shahpura '),
  district: long(80, 'Jaipur Rural '),
  pin: '303702',
};

const LONGEST_LINES: Sold[] = SEVEN.map((line) => ({
  ...line,
  sku: `${line.sku}-`.padEnd(40, 'X9'),
  description: long(200),
  price: '9999999.99',
}));

const quote = (sold: readonly Sold[], supply: 'intra' | 'inter' = 'intra'): QuoteForPrint => ({
  id: ID,
  entityId: 3,
  quoteNo: 'ASH/QT/2026-27/000412',
  createdAt: '2026-12-02T06:00:00.000Z',
  validUntil: '2027-01-01T18:29:59.000Z',
  customerName: 'Ramesh Kumar Meena',
  customerGstin: supply === 'inter' ? '24ABCDE1234F1Z5' : null,
  site: SITE,
  preparedBy: 'Priya Sharma',
  ...taxed(sold, supply),
});

type Milestone = ProformaForPrint['milestones'][number];

/** An order's payments, `state` and what was paid of each as the case needs it. */
const payments = (
  total: string,
  states: readonly {
    state: Milestone['state'];
    dueOn: string | null;
    paid?: string;
    waitsForLoan?: Milestone['waitsForLoan'];
  }[],
): Milestone[] => {
  const whole = Number(total.split('.')[0]);
  const first = Math.floor(whole * 0.4);
  const second = states.length === 2 ? whole - first : Math.floor(whole * 0.5);
  const amounts = [first, second, whole - first - second];
  const steps = [
    { label: 'Advance', dueRule: 'on_confirmation', dueDays: null },
    { label: 'Before the goods leave', dueRule: 'before_dispatch', dueDays: null },
    { label: 'After installation', dueRule: 'days_after_invoice', dueDays: 15 },
  ] as const;
  return states.map((s, i) => ({
    label: steps[i]?.label ?? '',
    dueRule: steps[i]?.dueRule ?? 'on_confirmation',
    dueDays: steps[i]?.dueDays ?? null,
    amount: `${String(amounts[i] ?? 0)}.00`,
    state: s.state,
    dueOn: s.dueOn,
    paidAmount: s.paid ?? '0.00',
    waitsForLoan: s.waitsForLoan ?? null,
  }));
};

function proforma(
  sold: readonly Sold[],
  states: Parameters<typeof payments>[1],
  over: Partial<ProformaForPrint> = {},
  supply: 'intra' | 'inter' = 'intra',
): ProformaForPrint {
  const amounts = taxed(sold, supply);
  return {
    id: ID,
    entityId: 3,
    proformaNo: 'ASH/PI/2026-27/0061',
    state: 'issued',
    createdAt: '2026-12-05T06:00:00.000Z',
    cancelledAt: null,
    soNo: 'ASH/SO/2026-27/0118',
    customerName: 'Ramesh Kumar Meena',
    customerGstin: supply === 'inter' ? '24ABCDE1234F1Z5' : null,
    site: SITE,
    preparedBy: 'Suresh Agarwal',
    ...amounts,
    milestones: payments(amounts.grandTotal, states),
    ...over,
  };
}
const DUE = { state: 'due', dueOn: TODAY } as const;
const WAITS = { state: 'pending', dueOn: null } as const;

const added = (amounts: readonly string[]): string => {
  const paise = amounts.reduce((sum, x) => sum + BigInt(x.replace('.', '')), 0n).toString();
  return `${paise.slice(0, -2)}.${paise.slice(-2)}`;
};

/** A challan's lines: `count` items, the first a kit with its parts, each at its value with GST. */
function challan(over: Partial<ChallanForPrint> = {}, count = 4): ChallanForPrint {
  const values = taxed(SEVEN, 'intra').lines.map((l) => added([l.taxableValue, l.cgst, l.sgst]));
  const lines: ChallanForPrint['lines'] = Array.from({ length: count }, (_, i) => {
    const line = SEVEN[i % SEVEN.length];
    if (line === undefined) throw new Error('no line');
    return {
      sku: line.sku,
      description: line.description,
      hsn: line.hsn,
      unit: line.unit,
      kit: i === 0,
      qty: line.qty,
      value: values[i % SEVEN.length] ?? null,
      partOfValue: null,
      serials:
        i === 1
          ? Array.from({ length: 9 }, (_x, n) => `WR540-26-${String(88412 + n)}`)
          : i === 2
            ? ['RMC-26K-20455']
            : [],
      components:
        i === 0
          ? [
              {
                sku: 'PMP-050',
                description: 'Pump, 5 HP, with its motor',
                unit: 'nos',
                qty: '1.000',
                value: '112000.00',
                serials: ['VK5-26-01183'],
              },
              {
                sku: 'CBL-FLAT-3C',
                description: 'Pump cable, flat, 3 core',
                unit: 'metre',
                qty: '80.500',
                value: '14070.00',
                serials: [],
              },
              {
                sku: 'CLP-SET',
                description: 'Clamp and rope set',
                unit: 'set',
                qty: '1.000',
                value: '4130.00',
                serials: [],
              },
            ]
          : [],
    };
  });
  return {
    id: ID,
    entityId: 3,
    challanNo: 'ASH/DC/2026-27/0034',
    createdAt: '2026-12-23T06:00:00.000Z',
    dispatchId: ID,
    dispatchNo: 341,
    kind: 'delivery',
    state: 'ready',
    cancelledAt: null,
    vehicleNo: 'RJ14GB4471',
    driverName: 'Ramkesh Meena',
    consignmentValue: added((over.lines ?? lines).map((l) => l.value ?? '0.00')),
    fromHub: {
      code: 'JPR',
      name: 'Jaipur godown',
      address: 'Plot 9, Sitapura Industrial Area, Jaipur',
      pin: '302022',
    },
    toHub: null,
    soNo: 'ASH/SO/2026-27/0118',
    placeOfSupplyState: '08',
    customerName: 'Ramesh Kumar Meena',
    customerGstin: null,
    site: SITE,
    ewayBillNo: '351200184471',
    packages: 5,
    lines,
    ...over,
  };
}
const TRANSFER: Partial<ChallanForPrint> = {
  kind: 'transfer',
  challanNo: 'ASH/DC/2026-27/0036',
  consignmentValue: null,
  soNo: null,
  placeOfSupplyState: null,
  customerName: null,
  customerGstin: null,
  site: null,
  toHub: {
    code: 'KTA',
    name: 'Kota godown',
    address: 'Road No. 5, Indraprastha Industrial Area, Kota',
    pin: '324005',
  },
};
/** Cancelled after midnight in India, and still the day before in UTC. */
const CANCELLED = { state: 'cancelled', cancelledAt: '2026-12-23T19:30:00.000Z' } as const;
const withoutValues = (data: ChallanForPrint): ChallanForPrint => ({
  ...data,
  lines: data.lines.map((l) => ({ ...l, value: null })),
});
/** Two kits that go in part: the first's parts had prices, one of the second's had none. */
function kitsInPart(): ChallanForPrint {
  const [kit] = challan({}, 1).lines;
  if (kit === undefined) throw new Error('no kit');
  const pump = kit.components.slice(0, 1);
  return challan({
    lines: [
      { ...kit, qty: '0', value: '112000.00', components: pump },
      {
        ...kit,
        qty: '0',
        value: null,
        partOfValue: '130200.00',
        components: pump.map((part) => ({ ...part, value: null, serials: ['VK5-26-01184'] })),
      },
    ],
  });
}

function purchaseOrder(
  over: Partial<PurchaseOrderWithRatesDto> = {},
  sold: readonly Sold[] = SEVEN.slice(0, 5),
  supply: 'intra' | 'inter' = 'intra',
): PurchaseOrderPrintData {
  const amounts = taxed(sold, supply);
  const taxTotal = [amounts.cgst, amounts.sgst, amounts.igst].reduce(
    (sum, x) => sum + Math.round(Number(x) * 100),
    0,
  );
  const order: PurchaseOrderWithRatesDto = {
    id: ID,
    entityId: 3,
    poNo: 'ASH/PO/2026-27/0021',
    vendorId: ID,
    vendorName: 'Marudhar Pumps and Motors',
    vendorArchived: false,
    deliverToWarehouseId: ID,
    hubName: 'Jaipur godown',
    state: 'approved',
    source: 'manual',
    expectedAt: '2026-12-18',
    overdue: false,
    draftedBy: ID,
    draftedByName: 'Gopal Sharma',
    approvedBy: ID,
    approvedByName: 'Anita Rathore',
    approvedAt: '2026-12-04T06:00:00.000Z',
    sentAt: null,
    sentVia: null,
    cancelReason: null,
    closeReason: null,
    vendorStateCode: supply === 'intra' ? '08' : '24',
    placeOfSupplyStateCode: '08',
    notes: 'Please call the store before the truck leaves.\nUnload at gate 2.',
    createdAt: '2026-12-03T06:00:00.000Z',
    updatedAt: null,
    lines: amounts.lines.map((line, i) => ({
      id: `${ID.slice(0, -4)}${String(1000 + i)}`,
      lineNo: i + 1,
      itemId: ID,
      sku: line.sku,
      itemName: line.description,
      isSerialTracked: false,
      serialPattern: null,
      isDcr: false,
      qty: line.qty,
      purchaseUnit: line.unit,
      stockUnit: line.unit,
      unitFactor: '1.000',
      qtyReceived: '0.000',
      hsn: line.hsn,
      taxRatePct: line.taxRatePct,
      unitRate: `${line.unitPrice}25`,
      amount: line.taxableValue,
      quoteId: null,
    })),
    totals: {
      subtotal: amounts.subtotal,
      cgst: amounts.cgst,
      sgst: amounts.sgst,
      igst: amounts.igst,
      taxTotal: (taxTotal / 100).toFixed(2),
      roundOff: amounts.roundOff,
      grandTotal: amounts.grandTotal,
    },
    approvalHolds: [],
    ...over,
  };
  return {
    order,
    company: {
      legalName: 'Agro Solar Hub',
      brandName: 'Agro Solar Hub',
      addressLines: [],
      gstin: null,
    },
    vendor: {
      name: order.vendorName,
      gstin: '08ABCDE1234F1Z5',
      addressLines: ['Shop 21, Station Road', 'Udaipur 313001'],
    },
    hub: { addressLines: ['Plot 9, Sitapura Industrial Area, Jaipur', '302022'] },
    // After midnight in India, and still the day before in UTC.
    cancelledAt: order.state === 'cancelled' ? '2026-12-06T19:30:00.000Z' : null,
  };
}

/** An order as a reader without supplier rates is given it: no rate, amount or total at all. */
function withoutRates(data: PurchaseOrderPrintData): PurchaseOrderPrintData {
  const drop = (from: object, keys: readonly string[]) =>
    Object.fromEntries(Object.entries(from).filter(([key]) => !keys.includes(key)));
  return {
    ...data,
    order: {
      ...drop(data.order, ['totals', 'approvalHolds']),
      lines: data.order.lines.map((l) => drop(l, ['unitRate', 'amount', 'quoteId'])),
    } as unknown as PurchaseOrderDto,
  };
}

function countSheet(count: number, over: Partial<StockCountPrint> = {}): StockCountPrint {
  const lines = Array.from({ length: count }, (_, i): StockCountPrint['lines'][number] => {
    const line = SEVEN[i % SEVEN.length];
    if (line === undefined) throw new Error('no line');
    // Every eleventh line differs, and every thirteenth was not counted.
    const differs = i % 11 === 3;
    const missed = i % 13 === 5;
    return {
      bin: `RACK-${String(1 + Math.floor(i / 12)).padStart(2, '0')}-SHELF-${String((i % 12) + 1).padStart(2, '0')}`,
      item: line.description,
      sku: line.sku,
      serial: i % 7 === 2 ? `RMC-26K-${String(20455 + i)}` : null,
      foundFrom: null,
      atStart: '1250.000',
      moved: i % 5 === 0 ? '-10.500' : '0.000',
      expected: i % 5 === 0 ? '1239.500' : '1250.000',
      counted: missed ? null : differs ? '1238.000' : i % 5 === 0 ? '1239.500' : '1250.000',
      variance: missed ? null : differs ? (i % 5 === 0 ? '-1.500' : '-12.000') : '0.000',
      value: missed ? null : differs ? '-4250.75' : '0.00',
    };
  });
  return {
    company: 'Agro Solar Hub',
    hub: 'Jaipur godown (JPR)',
    scope: 'The whole hub',
    state: 'Posted',
    startedAt: '2026-12-23T04:00:00.000Z',
    startedBy: 'Gopal Sharma',
    postedAt: '2026-12-23T12:45:00.000Z',
    note: 'Month-end count',
    lines,
    showsValues: true,
    netValue: '-17003.00',
    printedOn: '2026-12-23',
    ...over,
  };
}

const packOf = (over: Partial<DiscomPackForPrint> = {}, panels = 25): DiscomPackForPrint => ({
  ...fixtureDiscomPack(panels),
  ...over,
});

/**
 * The four papers of lines at every length that comes to the end of a page, each with the code of
 * its last line: what closes a paper never stands on a page without that line.
 */
export async function papersByLength(
  images: PaperImages,
): Promise<{ last: string; paper: PrintDocument }[]> {
  const company = companyOf('full', images);
  const all: { last: string; paper: PrintDocument }[] = [];
  for (let count = 5; count <= 30; count++) {
    const sold = many(count);
    const last = sold.at(-1)?.sku ?? '';
    const invoice = proformaPrintOf(proforma(sold, [DUE, WAITS]), company, UPI, TODAY);
    const goods = challan({}, count);
    all.push(
      { last, paper: await renderQuote(quotePrintOf(quote(sold), company)) },
      { last, paper: await renderProforma(invoice) },
      { last, paper: renderPurchaseOrder(purchaseOrder({}, sold), company, TODAY) },
      { last: goods.lines.at(-1)?.sku ?? '', paper: renderChallan(goods, company, TODAY) },
    );
  }
  return all;
}

/** Each paper that can be cancelled, long enough for several pages: every one of them says so. */
export async function longCancelledPapers(
  images: PaperImages,
): Promise<{ on: string; paper: PrintDocument }[]> {
  const company = companyOf('full', images);
  const invoice = proforma(many(40), [DUE, WAITS], {
    state: 'cancelled',
    cancelledAt: '2026-12-07T05:00:00.000Z',
  });
  const order = {
    ...purchaseOrder(
      { state: 'cancelled' },
      many(60).filter((line) => line.gst !== 'solar'),
    ),
    // Long enough to press on the vendor and the place of supply, which stand beside it here.
    hub: {
      addressLines: [
        'Plot 9, Sitapura Industrial Area, behind the Ring Road crossing, Tonk Road, Jaipur',
        '302022',
      ],
    },
  };
  return [
    {
      on: '07-12-2026',
      paper: await renderProforma(proformaPrintOf(invoice, company, UPI, TODAY)),
    },
    { on: '07-12-2026', paper: renderPurchaseOrder(order, company, TODAY) },
    { on: '24-12-2026', paper: renderChallan(challan(CANCELLED, 40), company, '2026-12-24') },
  ];
}

/** Every paper, by a name that says its kind and its case. */
export function papers(images: PaperImages): Record<string, () => Promise<PrintDocument>> {
  const quotation =
    (data: QuoteForPrint, company: Company = 'full') =>
    async () =>
      renderQuote(quotePrintOf(data, companyOf(company, images)));
  const invoice =
    (data: ProformaForPrint, company: Company = 'full', upi: string | null = UPI) =>
    async () =>
      renderProforma(proformaPrintOf(data, companyOf(company, images), upi, TODAY));
  const order =
    (data: PurchaseOrderPrintData, company: Company = 'full', version?: 1 | 2) =>
    () =>
      Promise.resolve(renderPurchaseOrder(data, companyOf(company, images), TODAY, version));
  const delivery =
    (data: ChallanForPrint, company: Company = 'full') =>
    () =>
      Promise.resolve(renderChallan(data, companyOf(company, images), '2026-12-23'));
  const count = (data: StockCountPrint) => () => Promise.resolve(renderStockCountSheet(data));
  const kit =
    (print: ReturnType<typeof spikeHandoverKit>, company: Company = 'full') =>
    () =>
      Promise.resolve(renderHandoverKit(print, companyOf(company, images), TODAY));
  const pack =
    (data: DiscomPackForPrint, company: Company = 'full') =>
    () =>
      Promise.resolve(
        renderDiscomPack({ pack: data, company: companyOf(company, images), printedOn: TODAY }),
      );
  const cancelled = purchaseOrder({ state: 'cancelled', cancelReason: 'Ordered twice' });

  return {
    'quote-seven': quotation(quote(SEVEN)),
    'quote-one': quotation(quote(SEVEN.slice(0, 1))),
    'quote-many': quotation(quote(many(40))),
    'quote-inter': quotation(quote([...SEVEN, ROOFTOP], 'inter')),
    'quote-solar': quotation(quote([ROOFTOP, ...SEVEN.slice(2, 4)])),
    'quote-zero': quotation(quote([{ ...ROOFTOP, price: '0.00', gst: '18.00' }])),
    'quote-longest': quotation(
      {
        ...quote(LONGEST_LINES),
        customerName: long(120, 'Ramesh Kumar Meena and Sons, '),
        customerGstin: '08ABCDE1234F1Z5',
        site: LONG_SITE,
        preparedBy: long(80, 'Priya Sharma '),
      },
      'longest',
    ),
    'quote-bare': quotation({ ...quote(SEVEN.slice(0, 2)), site: null, preparedBy: null }, 'bare'),
    'quote-letterhead': quotation(quote(SEVEN), 'letterhead'),

    'proforma-due': invoice(proforma(SEVEN, [DUE, WAITS])),
    'proforma-part-paid': invoice(
      proforma(SEVEN, [
        { state: 'part_paid', dueOn: TODAY, paid: '40000.50' },
        { state: 'due', dueOn: TODAY },
        WAITS,
      ]),
    ),
    'proforma-nothing-due': invoice(
      proforma(SEVEN, [{ state: 'paid', dueOn: '2026-11-20', paid: '119000.00' }, WAITS, WAITS]),
    ),
    'proforma-no-plan': invoice(proforma(SEVEN, [])),
    'proforma-no-upi': invoice(proforma(SEVEN, [DUE, WAITS]), 'full', null),
    'proforma-cancelled': invoice(
      proforma(SEVEN, [DUE, WAITS], {
        state: 'cancelled',
        cancelledAt: '2026-12-07T05:00:00.000Z',
      }),
    ),
    'proforma-many': invoice(proforma(many(40), [DUE, WAITS, WAITS])),
    'proforma-inter': invoice(proforma([...SEVEN, ROOFTOP], [DUE, WAITS], {}, 'inter')),
    'proforma-solar': invoice(proforma([ROOFTOP], [DUE, WAITS, WAITS])),
    'proforma-zero': invoice(proforma([{ ...ROOFTOP, price: '0.00', gst: '5.00' }], [])),
    'proforma-longest': invoice(
      proforma(LONGEST_LINES, [DUE, WAITS, WAITS], {
        customerName: long(120, 'Ramesh Kumar Meena and Sons, '),
        customerGstin: '08ABCDE1234F1Z5',
        site: LONG_SITE,
        preparedBy: long(80, 'Suresh Agarwal '),
      }),
      'longest',
      'agro-solar-hub-and-irrigation-works-of-rajasthan@sbi',
    ),
    'proforma-bare': invoice(
      proforma(SEVEN.slice(0, 2), [DUE], { site: null, preparedBy: null }),
      'bare',
      null,
    ),
    'proforma-letterhead': invoice(proforma(SEVEN, [DUE, WAITS]), 'letterhead'),

    'purchase-order': order(purchaseOrder()),
    'purchase-order-inter': order(purchaseOrder({}, SEVEN, 'inter')),
    'purchase-order-no-rates': order(withoutRates(purchaseOrder())),
    'purchase-order-cancelled': order(cancelled),
    'purchase-order-as-approved': order(cancelled, 'full', 1),
    'purchase-order-many': order(
      purchaseOrder(
        {},
        many(40).filter((l) => l.gst !== 'solar'),
      ),
    ),
    'purchase-order-longest': order(
      {
        ...purchaseOrder(
          {
            hubName: long(80, 'Jaipur godown '),
            approvedByName: long(80, 'Anita Rathore '),
            notes: long(500),
          },
          LONGEST_LINES,
        ),
        vendor: {
          name: long(120, 'Marudhar Pumps and Motors '),
          gstin: '08ABCDE1234F1Z5',
          addressLines: [long(120, 'Shop 21, Station Road, '), 'Udaipur 313001'],
        },
        hub: { addressLines: [long(200, 'Plot 9, Sitapura Industrial Area, '), '302022'] },
      },
      'longest',
    ),
    'purchase-order-bare': order(
      {
        ...purchaseOrder(
          { expectedAt: null, approvedByName: null, notes: null },
          SEVEN.slice(0, 1),
        ),
        vendor: { name: 'Marudhar Pumps and Motors', gstin: null, addressLines: [] },
        hub: { addressLines: [] },
      },
      'bare',
    ),

    'challan-delivery': delivery(challan()),
    'challan-collect': delivery(challan({ kind: 'collect', site: null, packages: 0 })),
    'challan-transfer': delivery(withoutValues(challan(TRANSFER))),
    'challan-many': delivery(challan({}, 40)),
    'challan-cancelled': delivery(challan(CANCELLED)),
    'challan-kits-in-part': delivery(kitsInPart()),
    'challan-longest': delivery(
      challan({
        customerName: long(120, 'Ramesh Kumar Meena and Sons, '),
        customerGstin: '08ABCDE1234F1Z5',
        site: LONG_SITE,
        driverName: long(120, 'Ramkesh Meena '),
        fromHub: {
          code: 'JPR-02-NORTH-GODOWN1',
          name: long(80, 'Jaipur godown '),
          address: long(200, 'Plot 9, Sitapura Industrial Area, '),
          pin: '302022',
        },
        lines: challan().lines.map((l) => ({
          ...l,
          description: long(200),
          sku: `${l.sku}-`.padEnd(40, 'X9'),
          value: '9999999.99',
          serials: l.serials.map((s) => s.padEnd(60, '-0001A')),
        })),
      }),
      'longest',
    ),
    'challan-bare': delivery(
      challan(
        {
          vehicleNo: null,
          driverName: null,
          ewayBillNo: null,
          packages: 0,
          site: null,
          consignmentValue: null,
          fromHub: { code: 'JPR', name: 'Jaipur godown', address: null, pin: null },
        },
        1,
      ),
      'bare',
    ),

    'count-sheet': count(countSheet(44)),
    'count-sheet-no-values': count(
      countSheet(12, { showsValues: false, netValue: null, postedAt: null, note: null }),
    ),
    'count-sheet-empty': count(countSheet(0, { netValue: '0.00', note: null })),
    'count-sheet-none-counted': count(
      countSheet(6, {
        postedAt: null,
        netValue: '0.00',
        lines: countSheet(6).lines.map((l) => ({
          ...l,
          counted: null,
          variance: null,
          value: null,
        })),
      }),
    ),
    'count-sheet-longest': count(
      countSheet(3, {
        company: long(80, 'Agro Solar Hub and Irrigation Works '),
        hub: long(100, 'Jaipur godown '),
        note: long(400),
        lines: countSheet(4).lines.map((l) => ({
          ...l,
          bin: 'RACK-12-SHELF-04-'.repeat(3).slice(0, 40) + '9',
          item: long(200),
          sku: `${l.sku}-`.padEnd(40, 'X9'),
          serial: 'SMP26C-0001A-'.repeat(8).slice(0, 100),
          foundFrom: null,
          atStart: '123456789.125',
        })),
      }),
    ),

    'handover-kit': kit(spikeHandoverKit(25, images.photo), 'letterhead'),
    'handover-kit-many': kit(spikeHandoverKit(400)),
    'handover-kit-bare': kit(
      {
        ...spikeHandoverKit(0),
        kit: { ...spikeHandoverKit(0).kit, site: null, cmc: null, items: [], flow: 'standard' },
      },
      'bare',
    ),
    'handover-kit-longest': kit(
      {
        ...spikeHandoverKit(3),
        kit: {
          ...spikeHandoverKit(3).kit,
          customerName: long(120, 'Ramesh Kumar Meena and Sons, '),
          serials: Array.from({ length: 3 }, (_, i) => ({
            itemName: long(200),
            serialNo: `${String(i)}SMP26C-0001A-`.repeat(8).slice(0, 100),
            startsOn: '2026-11-28',
            endsOn: '2031-11-27',
          })),
          items: [{ name: long(200), qty: '1234567.125', unit: 'metre' as const }],
        },
      },
      'longest',
    ),

    'discom-pack': pack(packOf(), 'letterhead'),
    'discom-pack-feasibility': pack(packOf({ gate: 'feasibility' })),
    'discom-pack-many': pack(packOf({}, 180)),
    'discom-pack-bare': pack(
      packOf({
        site: null,
        connection: {
          discom: null,
          consumerNo: null,
          portalApplicationNo: null,
          sanctionedLoadKw: null,
          sanctionedLoadLocked: false,
        },
        lines: [],
        sizing: null,
        delivered: false,
        serials: [],
        documents: [],
      }),
      'bare',
    ),
    'discom-pack-longest': pack(
      packOf({
        customerName: long(120, 'Ramesh Kumar Sharma and Sons, '),
        site: { ...LONG_SITE, stateCode: '08', lat: '26.789012', lng: '75.812345' },
        connection: {
          ...packOf().connection,
          discom: long(80, 'Jaipur Vidyut Vitran Nigam Limited '),
        },
        lines: packOf().lines.map((l) => ({ ...l, name: long(200) })),
        serials: packOf({}, 6).serials.map((s) => ({
          ...s,
          serialNo: `${s.serialNo}-`.padEnd(100, '0001A-'),
        })),
      }),
      'longest',
    ),

    proof: () =>
      Promise.resolve(
        renderLetterheadProof({
          company: companyOf('letterhead', images),
          upiId: UPI,
          printedOn: TODAY,
        }),
      ),
    'proof-bare': () =>
      Promise.resolve(
        renderLetterheadProof({
          company: companyOf('bare', images),
          upiId: null,
          printedOn: TODAY,
        }),
      ),
    'proof-longest': () =>
      Promise.resolve(
        renderLetterheadProof({
          company: companyOf('longest', images),
          upiId: 'agro-solar-hub-and-irrigation-works-of-rajasthan@sbi',
          printedOn: TODAY,
        }),
      ),
  };
}
