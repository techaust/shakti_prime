import { GUIDES, guideVersion, newId, type PdfRenderJob } from '@shakti/contracts';
import {
  envelopeCipher,
  localKeyProvider,
  sealBankDetails,
  type CompanyForPrint,
  type ProformaForPrint,
  type EntityRow,
  type FileStore,
  type StoredFile,
} from '@shakti/domain';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { companyPrintOf, DOCUMENT_TYPES, documentType, proformaPrintOf } from './documents';
import { spikeCompany } from './fixtures/spike-documents';

const cipher = envelopeCipher(localKeyProvider(randomBytes(32).toString('base64')));
const ACCOUNT = {
  bankName: 'State Bank of India',
  accountNumber: '30187264519',
  ifsc: 'SBIN0011528',
  branch: 'Sitapura, Jaipur',
};

function entity(id: number, overrides: Partial<EntityRow> = {}): EntityRow {
  return {
    id,
    code: `C${String(id)}`,
    legalName: `Company ${String(id)} Private Limited`,
    brandName: `Company ${String(id)}`,
    gstin: '08AAKFA4821M1Z8',
    stateCode: '08',
    upiId: null,
    addressLine1: 'Plot 14, Sitapura Industrial Area',
    addressLine2: null,
    city: 'Jaipur',
    pin: '302022',
    phone: null,
    email: null,
    website: null,
    bankDetailsSet: false,
    archivedAt: null,
    createdAt: new Date('2026-09-01T00:00:00Z'),
    updatedAt: new Date('2026-09-01T00:00:00Z'),
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

function file(entityId: number, purpose: 'entity_logo' | 'letterhead', contentType: string) {
  const id = newId();
  return {
    id,
    entityId,
    purpose,
    bucket: 'local',
    key: `${String(entityId)}/${purpose}/${id}.png`,
    name: 'logo.png',
    contentType,
    size: 3,
    sha256: 'a'.repeat(64),
    status: 'ready',
    createdBy: newId(),
    originalKey: undefined,
    deletedAt: null,
  } satisfies StoredFile;
}

/** A store holding the given keys, answering three bytes for each. */
function store(keys: readonly string[]): FileStore {
  const held = new Set(keys);
  return {
    bucket: 'local',
    scanned: false,
    put: () => Promise.resolve(),
    get: (key) => Promise.resolve(held.has(key) ? new Uint8Array([1, 2, 3]) : undefined),
    presignPut: () => Promise.reject(new Error('not here')),
    presignGet: () => Promise.reject(new Error('not here')),
    head: () => Promise.resolve(undefined),
    tags: () => Promise.resolve({}),
    delete: () => Promise.resolve(),
    list: () => Promise.resolve({ keys: [] }),
  };
}

describe('the selling company as the templates print it', () => {
  it('prints the address lines that are set, the images the store holds and the opened account', async () => {
    const logo = file(3, 'entity_logo', 'image/png');
    const letterhead = file(3, 'letterhead', 'image/webp');
    const read: CompanyForPrint = {
      entity: entity(3, {
        addressLine2: 'Near the water tank',
        phone: '+919812345678',
        email: 'office@company3.in',
        website: 'company3.in',
      }),
      logo,
      letterhead,
      sealedBank: await sealBankDetails(cipher, 3, ACCOUNT),
    };
    const company = await companyPrintOf(read, {
      store: store([logo.key, letterhead.key]),
      cipher,
      entityId: 3,
    });
    expect(company).toEqual({
      legalName: 'Company 3 Private Limited',
      brandName: 'Company 3',
      addressLines: ['Plot 14, Sitapura Industrial Area', 'Near the water tank', 'Jaipur 302022'],
      gstin: '08AAKFA4821M1Z8',
      phone: '+91 98123 45678',
      email: 'office@company3.in',
      website: 'company3.in',
      logo: { contentType: 'image/png', base64: 'AQID' },
      letterhead: { contentType: 'image/webp', base64: 'AQID' },
      bank: ACCOUNT,
    });
  });

  it('leaves out what is not recorded, and a picture the store no longer holds', async () => {
    const logo = file(3, 'entity_logo', 'image/png');
    const company = await companyPrintOf(
      {
        entity: entity(3, { addressLine1: null, city: null, pin: null, gstin: null }),
        logo,
        letterhead: undefined,
        sealedBank: null,
      },
      { store: store([]), cipher: undefined, entityId: 3 },
    );
    expect(company).toMatchObject({
      addressLines: [],
      gstin: null,
      phone: null,
      email: null,
      website: null,
      logo: null,
      letterhead: null,
      bank: null,
    });
  });

  it('never prints another company: its details, or an account sealed for another company', async () => {
    await expect(
      companyPrintOf(
        { entity: entity(4), logo: undefined, letterhead: undefined, sealedBank: null },
        { store: store([]), cipher, entityId: 3 },
      ),
    ).rejects.toMatchObject({ code: 'internal' });
    await expect(
      companyPrintOf(
        {
          entity: entity(3),
          logo: undefined,
          letterhead: undefined,
          sealedBank: await sealBankDetails(cipher, 4, ACCOUNT),
        },
        { store: store([]), cipher, entityId: 3 },
      ),
    ).rejects.toMatchObject({ code: 'integration_unavailable' });
  });

  it('is unavailable without a field cipher when an account is recorded', async () => {
    await expect(
      companyPrintOf(
        {
          entity: entity(3),
          logo: undefined,
          letterhead: undefined,
          sealedBank: await sealBankDetails(cipher, 3, ACCOUNT),
        },
        { store: store([]), cipher: undefined, entityId: 3 },
      ),
    ).rejects.toMatchObject({ code: 'integration_unavailable' });
  });
});

describe('the document registry', () => {
  it('prints the company proof page, under its own purpose, as the file the screen waits for', () => {
    const registered = documentType('company_letterhead_proof');
    expect(registered?.purpose).toBe('print_proof');
    const documentId = newId();
    const job: PdfRenderJob = {
      eventId: newId(),
      entityId: 1,
      target: {
        kind: 'document',
        documentType: 'company_letterhead_proof',
        documentId,
        version: 1,
      },
    };
    if (job.target.kind !== 'document') throw new Error('a document job');
    expect(registered?.fileId(job, job.target)).toBe(documentId);
  });

  it('prints the proof page, the quote, the purchase order, the proforma, the role guides, the delivery challan, the handover kit and the DISCOM pack, and has no loader yet for any other document', () => {
    expect(Object.keys(DOCUMENT_TYPES)).toEqual([
      'company_letterhead_proof',
      'quote',
      'purchase_order',
      'proforma',
      'role_guide',
      'delivery_challan',
      'handover_kit',
      'discom_pack',
    ]);
    expect(documentType('role_guide')?.purpose).toBe('role_guide');
    expect(documentType('quote')?.purpose).toBe('quote_pdf');
    expect(documentType('purchase_order')?.purpose).toBe('purchase_order_pdf');
    expect(documentType('proforma')?.purpose).toBe('proforma_pdf');
    expect(documentType('delivery_challan')?.purpose).toBe('challan_pdf');
    expect(documentType('handover_kit')?.purpose).toBe('handover_kit_pdf');
    expect(documentType('discom_pack')?.purpose).toBe('discom_pack_pdf');
  });
});

describe('a proforma as the template prints it (FN1)', () => {
  const read: ProformaForPrint = {
    id: newId(),
    entityId: 3,
    proformaNo: 'ASH/PI/2026-27/0001',
    state: 'issued' as const,
    createdAt: '2026-09-28T20:00:00.000Z',
    cancelledAt: null,
    soNo: 'ASH/SO/2026-27/0007',
    placeOfSupplyState: '08',
    supplyKind: 'intra' as const,
    subtotal: '1000.00',
    cgst: '90.00',
    sgst: '90.00',
    igst: '0.00',
    roundOff: '0.00',
    grandTotal: '1180.00',
    customerName: 'A customer',
    customerGstin: null,
    site: null,
    preparedBy: 'Accounts',
    lines: [
      {
        position: 1,
        sku: 'SKU-1',
        description: 'An item',
        unit: 'nos' as const,
        qty: '2.000',
        unitPrice: '500.00',
        hsn: '8413',
        taxRatePct: '18.00',
        goodsRatePct: null,
        servicesRatePct: null,
        taxableValue: '1000.00',
        cgst: '90.00',
        sgst: '90.00',
        igst: '0.00',
      },
    ],
    milestones: [
      {
        label: 'Advance',
        amount: '590.00',
        paidAmount: '90.50',
        dueOn: '2026-09-29',
        dueRule: 'on_confirmation' as const,
        dueDays: null,
        state: 'due' as const,
        waitsForLoan: null,
      },
      {
        label: 'Waived',
        amount: '100.00',
        paidAmount: '0.00',
        dueOn: '2026-09-29',
        dueRule: 'on_installation' as const,
        dueDays: null,
        state: 'waived' as const,
        waitsForLoan: null,
      },
      {
        label: 'Balance',
        amount: '490.00',
        paidAmount: '0.00',
        dueOn: null,
        dueRule: 'days_after_invoice' as const,
        dueDays: 30,
        state: 'pending' as const,
        waitsForLoan: null,
      },
    ],
  };

  it('places the amounts as the proforma holds them, its date in India, and the payments not waived', () => {
    const printed = proformaPrintOf(read, spikeCompany(), 'company@upi', '2026-09-30');
    expect(printed).toMatchObject({
      number: read.proformaNo,
      orderNumber: read.soNo,
      date: '2026-09-29',
      upiId: 'company@upi',
      cancelledOn: null,
      asOn: '2026-09-30',
      totals: {
        taxable: '1000.00',
        taxes: [
          { tax: 'CGST', amount: '90.00' },
          { tax: 'SGST', amount: '90.00' },
        ],
        rounding: '0.00',
        total: '1180.00',
      },
    });
    expect(printed.lines[0]).toMatchObject({
      quantity: '2',
      rate: '500.00',
      amount: '1000.00',
      hsn: '8413',
    });
    expect(printed.payments).toEqual([
      { label: 'Advance', due: 'On confirmation', amount: '590.00' },
      { label: 'Balance', due: '30 days after the invoice', amount: '490.00' },
    ]);
  });

  it('says that the rest is not asked for when a payment was waived, never on a cancelled one', () => {
    const rest = (over: Partial<ProformaForPrint>) =>
      proformaPrintOf({ ...read, ...over }, spikeCompany(), null, '2026-09-30').restNotAsked;
    expect(rest({})).toBe(true);
    expect(rest({ milestones: read.milestones.filter((m) => m.state !== 'waived') })).toBe(false);
    expect(rest({ state: 'cancelled', cancelledAt: '2026-10-01T20:00:00.000Z' })).toBe(false);
  });

  it('says that a payment the loan holds back waits for it, and asks for nothing', () => {
    const printed = proformaPrintOf(
      { ...read, milestones: read.milestones.map((m) => ({ ...m, waitsForLoan: 'disbursed' })) },
      spikeCompany(),
      'company@upi',
      '2026-09-30',
    );
    expect(printed.ask).toEqual({ kind: 'loan', until: 'disbursed', position: 1, of: 2 });
    expect(printed.payLink).toBeNull();
    expect(printed.payments.map((p) => p.due)).toEqual([
      'On confirmation, once the loan is paid out',
      '30 days after the invoice, once the loan is paid out',
    ]);
  });

  it('prints IGST alone across states', () => {
    const printed = proformaPrintOf(
      { ...read, supplyKind: 'inter', cgst: '0.00', sgst: '0.00', igst: '180.00' },
      spikeCompany(),
      null,
      '2026-09-30',
    );
    expect(printed.totals.taxes).toEqual([{ tax: 'IGST', amount: '180.00' }]);
  });

  it('adds the tax of the lines up for each rate, a works contract under both of its rates', () => {
    const line = read.lines[0];
    if (line === undefined) throw new Error('no line');
    const works = { taxRatePct: null, goodsRatePct: '12.00', servicesRatePct: '18.00' };
    const printed = proformaPrintOf(
      { ...read, lines: [line, { ...line, ...works, cgst: '69.00', sgst: '69.00' }, line] },
      spikeCompany(),
      null,
      '2026-09-30',
    );
    expect(printed.taxRates).toEqual([
      { rate: '18%', taxable: '2000.00', cgst: '180.00', sgst: '180.00', igst: '0.00' },
      { rate: '12% and 18%', taxable: '1000.00', cgst: '69.00', sgst: '69.00', igst: '0.00' },
    ]);
  });

  describe('the code to pay by UPI', () => {
    const company = spikeCompany();
    const printed = (over: Partial<ProformaForPrint> = {}, upiId: string | null = 'company@upi') =>
      proformaPrintOf({ ...read, ...over }, company, upiId, '2026-09-30');

    it('asks for what is unpaid of the payments due, to the company, for this proforma', () => {
      const { ask, payLink } = printed();
      expect(ask).toEqual({
        kind: 'now',
        amount: '499.50',
        received: '90.50',
        positions: [1],
        of: 2,
      });
      const link = new URL((payLink ?? '').replace('upi://pay', 'https://upi.test/pay'));
      expect(Object.fromEntries(link.searchParams)).toEqual({
        pa: 'company@upi',
        pn: company.brandName,
        am: '499.50',
        tn: read.proformaNo,
      });
    });

    const conditions: [string, Partial<ProformaForPrint>, string | null][] = [
      ['no UPI ID is recorded', {}, null],
      [
        'the proforma is cancelled',
        { state: 'cancelled', cancelledAt: '2026-10-01T20:00:00.000Z' },
        'company@upi',
      ],
      ['nothing is due yet', { milestones: read.milestones.slice(2) }, 'company@upi'],
      ['no payment is planned', { milestones: [] }, 'company@upi'],
    ];
    it.each(conditions)('is not made when %s', (_why, over, upiId) => {
      expect(printed(over, upiId).payLink).toBeNull();
    });

    it('gives the day of a cancel in India', () => {
      const cancelled = printed({ state: 'cancelled', cancelledAt: '2026-10-01T20:00:00.000Z' });
      expect(cancelled.ask).toEqual({ kind: 'cancelled' });
      expect(cancelled.cancelledOn).toBe('2026-10-02');
    });
  });
});

describe('a role guide as the render worker prints it (HP1)', () => {
  const target = (version: number) => ({
    kind: 'document' as const,
    documentType: 'role_guide' as const,
    documentId: '01990000-0000-7000-8000-00000000e101',
    version,
  });
  // The guide reads no record, so the worker's context is not used.
  const ctx = {} as Parameters<NonNullable<ReturnType<typeof documentType>>['print']>[1];

  it('prints the guide its version names, light on A4, under its own file name', async () => {
    const guide = documentType('role_guide');
    for (const name of GUIDES) {
      const printed = await guide?.print(target(guideVersion(name)), ctx);
      expect(printed?.document.html, name).toContain('color-scheme:light');
      expect(printed?.document.options.format, name).toBe('A4');
      expect(printed?.fileName, name).toMatch(/^Guide for .+\.pdf$/);
    }
    expect(guide?.fileId({} as never, target(1))).toBe(target(1).documentId);
  });

  it('refuses a version no guide has', async () => {
    await expect(
      documentType('role_guide')?.print(target(GUIDES.length + 1), ctx),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});
