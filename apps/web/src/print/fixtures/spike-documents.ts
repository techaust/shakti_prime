// Spike and test data for the print templates (ROADMAP §2 week 6). Used by
// `scripts/spike/print.ts`, the print tests and the print preview on the `/design` page (the
// design review's view of the templates, titled as a preview); never on a document. The
// customer, addresses and numbers are made up; the amounts are worked out here in whole
// paise only so the rendered documents read consistently. In the product every amount comes
// from the Price Master snapshot and the tax engine in packages/domain.
import type { CompanyPrint, PrintImage } from '../company';
import type { HandoverKitPrint } from '../handover-kit-template';
import type { BinLabelPrint, PackageLabelPrint, SerialLabelPrint } from '../label-template';
import type { ProformaPrint } from '../proforma-template';
import type { QuoteLinePrint, QuotePrint } from '../quote-template';

interface Product {
  description: string;
  detail: string;
  hsn: string;
  unit: string;
  /** Rate in paise, before tax. */
  rate: number;
  /** GST in basis points (1800 = 18%). */
  gst: number;
}

const PRODUCTS: Product[] = [
  {
    description: 'Solar pump set, 7.5 HP submersible',
    detail: 'AC motor, 100 m head, stainless steel',
    hsn: '8413',
    unit: 'Set',
    rate: 18_750_000,
    gst: 1200,
  },
  {
    description: 'Solar panels, 540 Wp mono PERC',
    detail: 'Module efficiency 21.1%',
    hsn: '8541',
    unit: 'Nos',
    rate: 1_425_000,
    gst: 1200,
  },
  {
    description: 'Pump controller with remote monitoring',
    detail: 'Matched to 7.5 HP, dry-run protection',
    hsn: '8504',
    unit: 'Nos',
    rate: 3_850_000,
    gst: 1800,
  },
  {
    description: 'Module mounting structure',
    detail: 'Hot-dip galvanised, for 14 panels',
    hsn: '7308',
    unit: 'Set',
    rate: 2_640_000,
    gst: 1800,
  },
  {
    description: 'DC cable, 4 sq mm',
    detail: 'Copper, UV resistant',
    hsn: '8544',
    unit: 'm',
    rate: 9_500,
    gst: 1800,
  },
  {
    description: 'Earthing kit',
    detail: 'Chemical earthing with lightning arrester',
    hsn: '8535',
    unit: 'Set',
    rate: 480_000,
    gst: 1800,
  },
  {
    description: 'Installation and commissioning',
    detail: 'At site, with foundation work',
    hsn: '9954',
    unit: 'Job',
    rate: 1_500_000,
    gst: 1800,
  },
];

const QUANTITY = [1, 14, 1, 1, 60, 1, 1];

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const tens = TENS[Math.floor(n / 10)] ?? '';
  const ones = ONES[n % 10] ?? '';
  return ones ? `${tens} ${ones}` : tens;
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds] ?? ''} Hundred` : '', rest ? belowHundred(rest) : '']
    .filter(Boolean)
    .join(' ');
}

/** Whole rupees in words, Indian style (lakh, crore). Spike data only. */
function rupeesInWords(rupees: number): string {
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return `Rupees ${parts.join(' ')} only`;
}

const money = (paise: number) =>
  `${Math.trunc(paise / 100)}.${String(Math.abs(paise % 100)).padStart(2, '0')}`;
const percent = (bp: number) => `${bp / 100}%`;

/**
 * The selling company of the spike documents, with a made-up address, GSTIN and bank account, and
 * the logo and letterhead when the caller has them.
 */
export function spikeCompany(
  images: { logo?: PrintImage; letterhead?: PrintImage } = {},
): CompanyPrint {
  return {
    legalName: 'Agro Solar Hub',
    brandName: 'Agro Solar Hub',
    addressLines: ['Plot 14, Sitapura Industrial Area', 'Jaipur, Rajasthan 302022'],
    gstin: '08AAKFA4821M1Z8',
    phone: null,
    email: null,
    website: null,
    logo: images.logo ?? null,
    letterhead: images.letterhead ?? null,
    bank: {
      bankName: 'State Bank of India',
      accountNumber: '32145698710',
      ifsc: 'SBIN0011528',
      branch: 'Sitapura, Jaipur',
    },
  };
}

/** A quotation with `sites` copies of the seven-line solar pump kit. */
export function spikeQuote(sites = 1): QuotePrint & { link: string } {
  const lines: QuoteLinePrint[] = [];
  const byRate = new Map<number, { on: number; tax: number }>();
  let taxable = 0;
  for (let s = 0; s < sites; s++) {
    PRODUCTS.forEach((p, i) => {
      const quantity = QUANTITY[i] ?? 1;
      const amount = p.rate * quantity;
      taxable += amount;
      const sum = byRate.get(p.gst) ?? { on: 0, tax: 0 };
      byRate.set(p.gst, {
        on: sum.on + amount,
        tax: sum.tax + Math.round((amount * p.gst) / 10_000),
      });
      lines.push({
        description: p.description,
        detail: sites > 1 ? `${p.detail}. Site ${s + 1}` : p.detail,
        hsn: p.hsn,
        quantity: String(quantity),
        unit: p.unit,
        rate: money(p.rate),
        gstRate: percent(p.gst),
        amount: money(amount),
      });
    });
  }
  const taxRates: QuotePrint['taxRates'] = [];
  let cgst = 0;
  let sgst = 0;
  for (const [rate, { on, tax }] of [...byRate].sort((a, b) => a[0] - b[0])) {
    const half = Math.round(tax / 2);
    taxRates.push({
      rate: percent(rate),
      taxable: money(on),
      cgst: money(half),
      sgst: money(tax - half),
      igst: money(0),
    });
    cgst += half;
    sgst += tax - half;
  }
  const taxTotal = cgst + sgst;
  const exact = taxable + taxTotal;
  const total = Math.round(exact / 100) * 100;
  return {
    company: spikeCompany(),
    number: sites > 1 ? 'ASH/QT/2026-27/000418' : 'ASH/QT/2026-27/000412',
    date: '2026-09-27',
    validUntil: '2026-10-27',
    customer: {
      name: 'Ramesh Kumar Meena',
      addressLines: ['Village Rampura, Tehsil Chomu', 'District Jaipur, Rajasthan 303702'],
      phone: '98290 41736',
      placeOfSupply: 'Rajasthan (08)',
    },
    lines,
    taxRates,
    totals: {
      taxable: money(taxable),
      taxes: [
        { tax: 'CGST', amount: money(cgst) },
        { tax: 'SGST', amount: money(sgst) },
      ],
      rounding: money(total - exact),
      total: money(total),
      totalInWords: rupeesInWords(total / 100),
    },
    terms: [
      'Prices are valid until the date above.',
      '50% advance with the order, the balance before dispatch.',
      'Delivery within 15 days of the advance.',
      'Five-year warranty on the pump and controller; 25-year performance warranty on the panels.',
    ],
    preparedBy: 'Priya Sharma',
    link: `https://shaktiprime.com/q/${sites > 1 ? 'ASH2627000418' : 'ASH2627000412'}`,
  };
}

/** FN1: the spike quotation as a proforma of its order, with an advance and a balance. */
export function spikeProforma(): ProformaPrint {
  const quote = spikeQuote(1);
  const advance = Math.round(Number(quote.totals.total) / 2);
  const balance = Number(quote.totals.total) - advance;
  return {
    company: quote.company,
    upiId: 'agrosolarhub@sbi',
    number: 'ASH/PI/2026-27/0001',
    date: '2026-09-29',
    orderNumber: 'ASH/SO/2026-27/0007',
    ask: {
      kind: 'now',
      amount: money(advance * 100),
      received: '0.00',
      positions: [1],
      of: 2,
    },
    asOn: '2026-09-29',
    cancelledOn: null,
    // Written as `upiIntentLink()` of @shakti/domain writes it, which this module does not load.
    payLink: `upi://pay?pa=agrosolarhub@sbi&pn=Agro%20Solar%20Hub&am=${money(advance * 100)}&tn=ASH%2FPI%2F2026-27%2F0001`,
    customer: {
      name: quote.customer.name,
      addressLines: quote.customer.addressLines,
      placeOfSupply: quote.customer.placeOfSupply,
    },
    lines: quote.lines,
    taxRates: quote.taxRates,
    totals: quote.totals,
    payments: [
      { label: 'Advance', due: 'On confirmation', amount: money(advance * 100) },
      { label: 'Balance', due: 'Before dispatch', amount: money(balance * 100) },
    ],
    restNotAsked: false,
    preparedBy: 'Priya Sharma',
  };
}

/**
 * A fixed record id for the labels' fixtures: UUID version 7, numbered from 1. The payloads are
 * written out as `labelPayload()` of @shakti/domain writes them, which this module does not load
 * (the journeys' runner imports it); `labels.test.ts` reads each one back with the domain's parser.
 */
function fixtureId(n: number): string {
  return `01960000-0000-7000-8000-${String(n).padStart(12, '0')}`;
}

/** `count` serial labels for pump controllers with consecutive serial numbers. */
export function spikeLabels(count: number): SerialLabelPrint[] {
  return Array.from({ length: count }, (_, i) => ({
    kind: 'serial',
    qrPayload: `SP1:S:${fixtureId(i + 1)}`,
    companyName: 'Agro Solar Hub',
    itemName: 'Pump controller with remote monitoring, 7.5 HP',
    sku: 'ASH-PC-075',
    serialNo: `ASH26C${String(i + 1).padStart(6, '0')}`,
  }));
}

/** `count` bin labels of one rack at the Jaipur godown. */
export function spikeBinLabels(count: number): BinLabelPrint[] {
  return Array.from({ length: count }, (_, i) => ({
    kind: 'bin',
    qrPayload: `SP1:B:${fixtureId(1000 + i + 1)}`,
    hubName: 'Jaipur godown',
    hubCode: 'JPR',
    binCode: `R04-S${String(i + 1).padStart(2, '0')}`,
  }));
}

/** The packages of one dispatch, for the package label dispatch prints (D2). */
export function spikePackageLabels(count: number): PackageLabelPrint[] {
  return Array.from({ length: count }, (_, i) => ({
    kind: 'package',
    qrPayload: `SP1:P:${fixtureId(2000 + i + 1)}`,
    hubName: 'Jaipur godown',
    hubCode: 'JPR',
    challanNo: 'ASH/DC/2026-27/000127',
    packageNo: i + 1,
    packageCount: count,
    toName: 'Ramesh Kumar Meena',
    place: 'Village Rampura, Chomu',
  }));
}

/**
 * One label of each kind with the longest words the contracts allow (INV-07): an item name of 120
 * characters, an item code of 40, a serial of 100, a bin code of 41, a hub's code of 20 and its
 * name of 80, a customer's name of 120 and a place of 551. `widest` writes the codes in the widest letter of the type.
 */
export function longestLabels(widest: boolean): {
  serial: SerialLabelPrint[];
  bin: BinLabelPrint[];
  package: PackageLabelPrint[];
} {
  const code = (length: number, pattern: string) =>
    (widest ? 'W' : pattern).repeat(length).slice(0, length - 1) + '9';
  const words = (length: number) =>
    'Pump controller with remote monitoring and a dry run guard '.repeat(6).slice(0, length - 1) +
    's';
  const hubName = words(80);
  return {
    serial: spikeLabels(1).map((label) => ({
      ...label,
      companyName: 'Shakti Motor Pumps',
      itemName: words(120),
      sku: code(40, 'SMP-SUB-075-3PH-100M/'),
      serialNo: code(100, 'SMP26C-0001A-'),
    })),
    bin: spikeBinLabels(1).map((label) => ({
      ...label,
      hubName,
      hubCode: code(20, 'JPR-02-'),
      binCode: code(41, 'RACK-12-SHELF-04-'),
    })),
    package: spikePackageLabels(1).map((label) => ({
      ...label,
      hubName,
      hubCode: code(20, 'JPR-02-'),
      toName: words(120),
      // A site with no village: its address, tehsil, district and PIN code.
      place: `${words(300)}, ${words(120)}, ${words(120)} 302013`,
    })),
  };
}

/**
 * A PM Surya Ghar handover kit (J11) with `serials` warranty cards (every fifth item with no
 * warranty months, so no dates on its card), three items without serials, its maintenance contract,
 * and the commissioning report drawn from `photo` (the net meter certificate left unfiled).
 */
export function spikeHandoverKit(serials = 25, photo: PrintImage | null = null): HandoverKitPrint {
  return {
    kit: {
      id: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8b01',
      entityId: 3,
      projectId: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8b02',
      projectNo: 'ASH/PRJ/2026-27/0042',
      soNo: 'ASH/SO/2026-27/0117',
      flow: 'surya_ghar',
      handedOverAt: '2026-11-28T06:30:00.000Z',
      customerName: 'Ramesh Kumar Meena',
      site: { village: 'Bassi', district: 'Jaipur', pin: '303301', stateCode: '08' },
      cmc: { startsOn: '2026-11-28', endsOn: '2031-11-27' },
      serials: Array.from({ length: serials }, (_, i) => ({
        itemName: i % 5 === 4 ? 'Mounting structure kit, 3 kW' : 'Solar panel, 540 Wp mono PERC',
        serialNo: `ASH-MOD-${String(240_100 + i)}`,
        startsOn: i % 5 === 4 ? null : '2026-11-28',
        endsOn: i % 5 === 4 ? null : '2051-11-27',
      })),
      items: [
        { name: 'DC cable, 4 sq mm', qty: '30.000', unit: 'metre' },
        { name: 'Earthing kit', qty: '1.000', unit: 'set' },
        { name: 'Lightning arrester', qty: '1.000', unit: 'nos' },
      ],
      certificates: [
        {
          requirementKey: 'commissioning_report',
          file:
            photo === null
              ? null
              : {
                  id: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8b03',
                  key: '3/customer_document/commissioning.png',
                  contentType: photo.contentType,
                },
        },
        { requirementKey: 'net_meter_certificate', file: null },
      ],
    },
    certificates: [
      { requirementKey: 'commissioning_report', pages: photo === null ? null : [photo] },
      { requirementKey: 'net_meter_certificate', pages: null },
    ],
  };
}
