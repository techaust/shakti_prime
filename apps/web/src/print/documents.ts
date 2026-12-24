// The document types the render worker prints (ADR 0009, docs/03-roadmap-appendix/phase1.md §6.4). Each type
// names the purpose its PDF is stored under, the file id a job of it records (so a repeated
// delivery records one file), the loader that reads the document as the worker principal, the
// template that prints it, and, once the document has a record of its own (a quote, with S1), the
// command that attaches the PDF to it. A type with no entry here is refused by the worker.
import {
  CHALLAN_PDF_AS_READY,
  CHALLAN_PDF_CANCELLED,
  DomainError,
  guideOfVersion,
  PO_PDF_AS_APPROVED,
  PROFORMA_PDF_AS_ISSUED,
  PROFORMA_PDF_CANCELLED,
  type ChallanForPrint,
  type ChallanPdfVersion,
  type Guide,
  type HandoverKitForPrint,
  PO_PDF_CANCELLED,
  type LabelKind,
  type LabelSize,
  type LabelsForPrintDto,
  type PdfDocumentType,
  type PdfRenderJob,
  type Principal,
  type ProformaPdfVersion,
  type PurchaseOrderPdfVersion,
  type RenderedFilePurpose,
} from '@shakti/contracts';
import {
  attachChallanPdf,
  attachDiscomPack,
  attachHandoverKit,
  attachProformaPdf,
  attachQuotePdf,
  executeCommand,
  executeQuery,
  guideFileIds,
  isListedPayment,
  labelPayload,
  loadChallanForPrint,
  loadCompanyForPrint,
  loadDiscomPackForPrint,
  loadHandoverKitForPrint,
  loadLabelsForPrint,
  loadProformaForPrint,
  loadQuoteForPrint,
  openBankDetails,
  proformaAsk,
  purchaseOrderForPrint,
  purchaseOrderPdfFileId,
  quoteErasureMark,
  retireRenderedFiles,
  taxByRate,
  upiIntentLink,
  type CompanyForPrint,
  type FieldCipher,
  type FileStore,
  type Logger,
  type PurchaseOrderPrintData,
  type ProformaForPrint,
  type QuoteForPrint,
  type RatedLine,
  type StoredFile,
} from '@shakti/domain';
import { guideHelp } from '../help/content';
import { renderChallan } from './challan-template';
import type { CompanyPrint, PrintImage } from './company';
import { formatCompanyPhone } from './company-phone';
import {
  renderHandoverKit,
  type HandoverKitCertificate,
  type HandoverKitPrint,
} from './handover-kit-template';
import { renderPdfPages } from '../workers/files/pdf-pages';
import { printCopy, type PrintCopy } from './copy';
import { renderDiscomPack, type DiscomPackPrint } from './discom-pack-template';
import { istDay } from '../screens/ist';
import { formatDate } from './format';
import { guideEdition } from './guide-edition';
import { guideFileName, renderGuide, type GuidePrint } from './guide-template';
import { renderLabelsHtml, type LabelPrint } from './label-template';
import { renderLetterheadProof, type LetterheadProofPrint } from './letterhead-proof-template';
import { purchaseOrderPdfFileName } from './purchase-order-file';
import { renderPurchaseOrder } from './purchase-order-template';
import { renderProforma, type ProformaPrint } from './proforma-template';
import type { PrintDocument, TaxRatePrint } from './paper';
import { renderQuote, type QuotePrint } from './quote-template';
import { rupeesInWords } from './words';

/** A job's document: `kind: 'document'` of `PdfRenderJob`. */
export type DocumentTarget = Extract<PdfRenderJob['target'], { kind: 'document' }>;

/** What a loader is given: the worker principal of the job's company and the runtime's ports. */
export interface LoadContext {
  /** `system:workers` for the job's company alone (`files.process`). */
  principal: Principal;
  entityId: number;
  requestId: string;
  store: FileStore;
  /** Opens the company's bank account; without one, a company with an account is not printed. */
  cipher: FieldCipher | undefined;
  /** Today in IST, "YYYY-MM-DD". */
  today: string;
}

/** What a read of the job's own record needs. */
export type ReadContext = Pick<LoadContext, 'principal' | 'entityId' | 'requestId'>;

/** What an attach step is given: the worker principal of the job's company and the runtime. */
export interface AttachContext {
  principal: Principal;
  entityId: number;
  requestId: string;
  hosted: boolean;
  /** The file store, for a step that deletes the files the new one replaces. */
  store: FileStore;
  logger: Logger;
}

/** What a paper is recorded with when its own record takes it in the same step. */
export interface RecordedWith {
  quoteId: string;
  /** How the customer stood with erasure before the quote was read (`quoteErasureMark`). */
  erasureSeen: string;
}

export interface DocumentType<D> {
  purpose: RenderedFilePurpose;
  /** The id of the file a job of this type records. */
  fileId: (job: PdfRenderJob, target: DocumentTarget) => string;
  /** What a person sees the file called when they open it. */
  fileName: (data: D) => string;
  load: (target: DocumentTarget, ctx: LoadContext) => Promise<D>;
  render: (data: D) => Promise<PrintDocument> | PrintDocument;
  /**
   * Whether the job asks for a file this app would now fill with something else (a guide's edition
   * of another release, a challan whose dispatch was cancelled before it printed): the worker then
   * finishes it without printing.
   */
  outdated?: (target: DocumentTarget, ctx: ReadContext) => Promise<boolean>;
  /**
   * For a paper that names a customer whose erasure takes it (a quote's): read before the document
   * is loaded, and handed to the record, which attaches the paper in the same transaction that
   * makes it ready. So no ready copy stands that an erasure would not find.
   */
  recordedWith?: (target: DocumentTarget, ctx: ReadContext) => Promise<RecordedWith>;
  /**
   * Attaches the recorded file to the document's own record, for a document that has one (a
   * quote's PDF on the quote); run after the file is recorded, again on a delivery that runs
   * again, so it must change nothing the second time.
   */
  attach?: (target: DocumentTarget, fileId: string, ctx: AttachContext) => Promise<void>;
}

const IMAGE_TYPES = new Set<string>(['image/jpeg', 'image/png', 'image/webp']);

/** A stored logo or letterhead, inlined; a file the store no longer holds is left out. */
async function inlineImage(
  file: Pick<StoredFile, 'key' | 'contentType'> | undefined,
  store: FileStore,
): Promise<PrintImage | null> {
  if (file === undefined || !IMAGE_TYPES.has(file.contentType)) return null;
  const bytes = await store.get(file.key);
  if (bytes === undefined) return null;
  return {
    contentType: file.contentType as PrintImage['contentType'],
    base64: Buffer.from(bytes).toString('base64'),
  };
}

/**
 * The selling company as the templates print it: read as the worker for the job's company only,
 * then the bank account opened and the images fetched outside the read's transaction.
 */
export async function loadCompanyPrint(ctx: LoadContext): Promise<CompanyPrint> {
  return companyPrintOf(await readCompanyForPrint(ctx), ctx);
}

function readCompanyForPrint(ctx: LoadContext): Promise<CompanyForPrint> {
  return executeQuery(
    ctx.principal,
    { entityIds: [ctx.entityId], requestId: ctx.requestId },
    (q) => loadCompanyForPrint(q, ctx.entityId),
    { name: 'print.company.load' },
  );
}

/**
 * The buying company of a purchase order as its PDF prints it (U2): the letterhead strip, logo,
 * name, address and GSTIN, read as the render worker for that one company, as the quote's are;
 * never the bank account, which an order to a vendor does not carry.
 */
export async function loadCompanyLetterhead(
  ctx: Pick<LoadContext, 'principal' | 'entityId' | 'requestId' | 'store'>,
): Promise<CompanyPrint> {
  const read: CompanyForPrint = await executeQuery(
    ctx.principal,
    { entityIds: [ctx.entityId], requestId: ctx.requestId },
    (q) => loadCompanyForPrint(q, ctx.entityId),
    { name: 'print.company.letterhead' },
  );
  return companyPrintOf(read, { ...ctx, cipher: undefined }, { bank: false });
}

/** `CompanyForPrint` as the templates print it (exported for the loader's tests). */
export async function companyPrintOf(
  read: CompanyForPrint,
  ctx: Pick<LoadContext, 'store' | 'cipher' | 'entityId'>,
  options: { bank: boolean } = { bank: true },
): Promise<CompanyPrint> {
  const { entity } = read;
  if (entity.id !== ctx.entityId) {
    throw new DomainError('internal', 'the print loader read another company');
  }
  let bank: CompanyPrint['bank'] = null;
  if (options.bank && read.sealedBank !== null) {
    if (ctx.cipher === undefined) {
      throw new DomainError('integration_unavailable', 'no field cipher to open the bank account');
    }
    try {
      bank = await openBankDetails(ctx.cipher, entity.id, read.sealedBank);
    } catch (error) {
      throw new DomainError(
        'integration_unavailable',
        'the bank account could not be opened',
        {},
        { cause: error },
      );
    }
  }
  const city = [entity.city, entity.pin].filter((part) => part !== null).join(' ');
  return {
    legalName: entity.legalName,
    brandName: entity.brandName,
    addressLines: [entity.addressLine1, entity.addressLine2, city === '' ? null : city].filter(
      (line): line is string => line !== null && line !== '',
    ),
    gstin: entity.gstin,
    phone: entity.phone === null ? null : formatCompanyPhone(entity.phone),
    email: entity.email,
    website: entity.website,
    logo: await inlineImage(read.logo, ctx.store),
    letterhead: await inlineImage(read.letterhead, ctx.store),
    bank,
  };
}

/**
 * Retires the company's earlier files a new one replaces and deletes their bytes
 * (`files.document.retire`). A delivery that runs again finds nothing left to retire, so a deletion
 * the store refuses is logged and left to the hourly files sweep (`sweepRetiredFiles`).
 */
async function retireEarlier(
  ctx: AttachContext,
  keepFileId: string,
  kind: { purpose: 'print_proof' } | { purpose: 'role_guide'; documentVersion: number },
): Promise<void> {
  const { keys } = await executeCommand(
    ctx.principal,
    { entityIds: [ctx.entityId], requestId: ctx.requestId },
    retireRenderedFiles,
    { entityId: ctx.entityId, keepFileId, ...kind },
    { hosted: ctx.hosted },
  );
  for (const key of keys) {
    try {
      await ctx.store.delete(key);
    } catch (error) {
      ctx.logger.log('warn', 'print.retired_delete_failed', {
        requestId: ctx.requestId,
        entityId: ctx.entityId,
        error,
      });
    }
  }
}

const letterheadProof: DocumentType<LetterheadProofPrint> = {
  purpose: 'print_proof',
  // The proof's id is its file's id: the screen that asked for it waits for that file.
  fileId: (_job, target) => target.documentId,
  fileName: (data) => printCopy()('proof.fileName', { name: data.company.brandName }),
  load: async (_target, ctx) => {
    const read = await readCompanyForPrint(ctx);
    return {
      company: await companyPrintOf(read, ctx),
      upiId: read.entity.upiId,
      printedOn: ctx.today,
    };
  },
  render: (data) => renderLetterheadProof(data),
  // Each proof page prints the bank account in full, so the company's earlier pages are retired
  // once this one is recorded (P4 review L10); a replaced account is then readable nowhere.
  attach: (_target, fileId, ctx) => retireEarlier(ctx, fileId, { purpose: 'print_proof' }),
};

/** Whether `fileId` is one of the ids of the guide's edition this app prints now. */
async function currentGuideFile(entityId: number, guide: Guide, fileId: string): Promise<boolean> {
  return guideFileIds(entityId, guide, await guideEdition(guide)).includes(fileId);
}

// HP1: a role's one-page guide.
const roleGuide: DocumentType<GuidePrint> = {
  purpose: 'role_guide',
  // The document's id is its file's id, worked out from the company, the guide and its edition
  // (`guideFileIds`): the help panel that asked for it waits for that file.
  fileId: (_job, target) => target.documentId,
  fileName: (data) => guideFileName(data.title),
  // The version names the guide (`guideVersion`); the guide is the repository's own Markdown, with
  // no record of the company, so nothing is read from the database.
  load: async (target) => {
    const guide = guideOfVersion(target.version);
    if (guide === undefined) {
      throw new DomainError('validation_failed', 'no guide has this version', {
        version: target.version,
      });
    }
    return guideHelp(guide);
  },
  render: (data) => renderGuide(data),
  // A job asked for before a release, or by one since taken back, names another edition's file,
  // which must never hold these words: nothing is printed, and asking again gets the current guide.
  outdated: async (target, { entityId }) => {
    const guide = guideOfVersion(target.version);
    return guide !== undefined && !(await currentGuideFile(entityId, guide, target.documentId));
  },
  // The guide's earlier editions are retired once the one the app prints now is recorded. A
  // delivery that finds another edition's file already recorded retires nothing.
  attach: async (target, fileId, ctx) => {
    const guide = guideOfVersion(target.version);
    if (guide === undefined || !(await currentGuideFile(ctx.entityId, guide, fileId))) return;
    await retireEarlier(ctx, fileId, {
      purpose: 'role_guide',
      documentVersion: target.version,
    });
  },
};

/** A quote's site as the customer block prints it: the street, the village and the district. */
function siteLines(site: QuoteForPrint['site'] | ProformaForPrint['site']): string[] {
  if (site === null) return [];
  const join = (parts: (string | null)[]) =>
    parts.filter((p): p is string => p !== null && p !== '').join(', ');
  return [
    join([site.address]),
    join([site.village, site.tehsil]),
    join([site.district, site.pin]),
  ].filter((line) => line !== '');
}

/** A GST rate as it is printed: a line's own rate, or the goods and services rates of a split. */
function lineRate(
  line: Pick<QuoteForPrint['lines'][number], 'taxRatePct' | 'goodsRatePct' | 'servicesRatePct'>,
  t: PrintCopy,
): string {
  if (line.taxRatePct !== null) return t('quote.gstRate', { rate: Number(line.taxRatePct) });
  return t('quote.gstComposite', {
    goods: Number(line.goodsRatePct ?? '0'),
    services: Number(line.servicesRatePct ?? '0'),
  });
}

/** The tax for each GST rate, added up from the lines by the domain. */
function taxRates(lines: readonly RatedLine[], t: PrintCopy): TaxRatePrint[] {
  return taxByRate(lines).map((row) => ({
    rate: lineRate(row, t),
    taxable: row.taxableValue,
    cgst: row.cgst,
    sgst: row.sgst,
    igst: row.igst,
  }));
}

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/**
 * A quote as the quotation template prints it (docs/03-roadmap-appendix/phase1.md §7.3): the amounts exactly as
 * the quote holds them, priced by the Price Master and taxed by the engine when it was made; this
 * only places and words them. The place of supply is the state's name and code; the terms say
 * until when the prices hold. No phone number is printed, and no QR code until customers have a
 * page to open (Phase 2).
 */
export function quotePrintOf(quote: QuoteForPrint, company: CompanyPrint): QuotePrint {
  const t = printCopy();
  const stateKey = `states.${quote.placeOfSupplyState}` as 'states.08';
  const validUntil = istDay(new Date(quote.validUntil));
  return {
    company,
    number: quote.quoteNo,
    date: istDay(new Date(quote.createdAt)),
    validUntil,
    customer: {
      name: quote.customerName,
      addressLines: siteLines(quote.site),
      ...(quote.customerGstin === null ? {} : { gstin: quote.customerGstin }),
      placeOfSupply: t.has(stateKey)
        ? t('quote.placeOfSupplyState', {
            state: t(stateKey),
            code: quote.placeOfSupplyState,
          })
        : quote.placeOfSupplyState,
    },
    lines: quote.lines.map((line) => ({
      description: line.description,
      detail: line.sku,
      hsn: line.hsn ?? '',
      quantity: plainQty(line.qty),
      unit: t(`quote.units.${line.unit}`),
      rate: line.unitPrice,
      gstRate: lineRate(line, t),
      amount: line.taxableValue,
    })),
    taxRates: taxRates(quote.lines, t),
    totals: {
      taxable: quote.subtotal,
      taxes: taxHeads(quote),
      rounding: quote.roundOff,
      total: quote.grandTotal,
      totalInWords: rupeesInWords(quote.grandTotal, t),
    },
    terms: [t('quote.termValidity', { date: formatDate(validUntil) })],
    preparedBy: quote.preparedBy ?? '',
  };
}

const quoteDocument: DocumentType<QuotePrint> = {
  purpose: 'quote_pdf',
  // One file per request to print: a delivery that runs again finds the file it recorded.
  fileId: (job) => job.eventId,
  fileName: (data) => printCopy()('quote.fileName', { number: data.number.replaceAll('/', '-') }),
  load: async (target, ctx) => {
    const quote = await executeQuery(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      (q) => loadQuoteForPrint(q, target.documentId),
      { name: 'print.quote.load' },
    );
    if (quote.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    return quotePrintOf(quote, await loadCompanyPrint(ctx));
  },
  render: (data) => renderQuote(data),
  recordedWith: async (target, ctx) => ({
    quoteId: target.documentId,
    erasureSeen: await executeQuery(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      (q) => quoteErasureMark(q, ctx.entityId, target.documentId),
      { name: 'print.quote.erasure_mark' },
    ),
  }),
  // The record attached it already; a delivery that finds the file recorded attaches it again.
  attach: async (target, fileId, ctx) => {
    await executeCommand(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      attachQuotePdf,
      { entityId: ctx.entityId, quoteId: target.documentId, fileId },
      { hosted: ctx.hosted },
    );
  },
};

/** The printed GST heads of a document: CGST and SGST within the state, IGST across states. */
function taxHeads(doc: {
  supplyKind: 'intra' | 'inter';
  cgst: string;
  sgst: string;
  igst: string;
}): QuotePrint['totals']['taxes'] {
  return doc.supplyKind === 'intra'
    ? [
        { tax: 'CGST', amount: doc.cgst },
        { tax: 'SGST', amount: doc.sgst },
      ]
    : [{ tax: 'IGST', amount: doc.igst }];
}

/**
 * A proforma as the proforma template prints it (docs/03-roadmap-appendix/phase5.md §6.1): the
 * amounts exactly as the proforma holds them, copied from its order; this only places and words
 * them, with the order's payments and the company's UPI ID. What to pay now is what is unpaid of the
 * payments due on `asOn`, the day it is printed; the code to pay it by UPI is made only for that
 * amount, so a proforma with nothing due, no payment plan, no UPI ID or a cancelled one has none.
 */
export function proformaPrintOf(
  proforma: ProformaForPrint,
  company: CompanyPrint,
  upiId: string | null,
  asOn: string,
): ProformaPrint {
  const t = printCopy();
  const cancelled = proforma.state === 'cancelled';
  const ask = proformaAsk({
    cancelled,
    grandTotal: proforma.grandTotal,
    payments: proforma.milestones,
  });
  const stateKey = `states.${proforma.placeOfSupplyState}` as 'states.08';
  return {
    company,
    upiId,
    number: proforma.proformaNo,
    date: istDay(new Date(proforma.createdAt)),
    orderNumber: proforma.soNo,
    ask,
    asOn,
    cancelledOn:
      cancelled && proforma.cancelledAt !== null ? istDay(new Date(proforma.cancelledAt)) : null,
    payLink:
      ask.kind === 'now' && upiId !== null
        ? upiIntentLink({
            upiId,
            payee: company.brandName,
            amount: ask.amount,
            note: proforma.proformaNo,
          })
        : null,
    customer: {
      name: proforma.customerName,
      addressLines: siteLines(proforma.site),
      ...(proforma.customerGstin === null ? {} : { gstin: proforma.customerGstin }),
      placeOfSupply: t.has(stateKey)
        ? t('quote.placeOfSupplyState', {
            state: t(stateKey),
            code: proforma.placeOfSupplyState,
          })
        : proforma.placeOfSupplyState,
    },
    lines: proforma.lines.map((line) => ({
      description: line.description,
      detail: line.sku,
      hsn: line.hsn ?? '',
      quantity: plainQty(line.qty),
      unit: t(`quote.units.${line.unit}`),
      rate: line.unitPrice,
      gstRate: lineRate(line, t),
      amount: line.taxableValue,
    })),
    taxRates: taxRates(proforma.lines, t),
    totals: {
      taxable: proforma.subtotal,
      taxes: taxHeads(proforma),
      rounding: proforma.roundOff,
      total: proforma.grandTotal,
      totalInWords: rupeesInWords(proforma.grandTotal, t),
    },
    payments: proforma.milestones.filter(isListedPayment).map((m) => {
      const rule = t(`proforma.dueRule.${m.dueRule}`, { days: m.dueDays ?? 0 });
      return {
        label: m.label,
        due:
          m.waitsForLoan === null ? rule : t('proforma.afterLoan', { rule, loan: m.waitsForLoan }),
        amount: m.amount,
      };
    }),
    // Nobody is asked for anything against a cancelled proforma, waived or not.
    restNotAsked: !cancelled && proforma.milestones.some((m) => !isListedPayment(m)),
    preparedBy: proforma.preparedBy ?? '',
  };
}

/** A job's version of a proforma's PDF; any other number is a type no loader prints. */
function proformaVersion(target: DocumentTarget): ProformaPdfVersion {
  if (target.version === PROFORMA_PDF_AS_ISSUED || target.version === PROFORMA_PDF_CANCELLED) {
    return target.version;
  }
  throw new DomainError('not_found', `a proforma has no version ${target.version}`, {
    reason: 'document_type_unknown',
  });
}

function readProforma(target: DocumentTarget, ctx: ReadContext): Promise<ProformaForPrint> {
  return executeQuery(
    ctx.principal,
    { entityIds: [ctx.entityId], requestId: ctx.requestId },
    (q) => loadProformaForPrint(q, target.documentId),
    { name: 'print.proforma.load' },
  );
}

const proformaDocument: DocumentType<ProformaPrint> = {
  purpose: 'proforma_pdf',
  // One file per request to print: a delivery that runs again finds the file it recorded.
  fileId: (job) => job.eventId,
  fileName: (data) =>
    printCopy()('proforma.fileName', { number: data.number.replaceAll('/', '-') }),
  load: async (target, ctx) => {
    const proforma = await readProforma(target, ctx);
    if (proforma.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    const read = await readCompanyForPrint(ctx);
    return proformaPrintOf(proforma, await companyPrintOf(read, ctx), read.entity.upiId, ctx.today);
  },
  render: (data) => renderProforma(data),
  // Cancelled before the first print: only the marked one is printed, by the job of the cancel.
  outdated: async (target, ctx) =>
    proformaVersion(target) === PROFORMA_PDF_AS_ISSUED &&
    (await readProforma(target, ctx)).state === 'cancelled',
  attach: async (target, fileId, ctx) => {
    const { attached } = await executeCommand(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      attachProformaPdf,
      {
        entityId: ctx.entityId,
        proformaId: target.documentId,
        fileId,
        version: proformaVersion(target),
      },
      { hosted: ctx.hosted },
    );
    // Cancelled while it was printing, or delivered again after the cancel: the job is done, and
    // the proforma opens the one marked cancelled.
    if (!attached) {
      ctx.logger.log('info', 'print.superseded', { requestId: ctx.requestId, fileId });
    }
  },
};

/** A registered type, its data type hidden: what the worker calls. */
export interface RegisteredDocument {
  purpose: RenderedFilePurpose;
  fileId: (job: PdfRenderJob, target: DocumentTarget) => string;
  /** Loads the document and prints its template: the page and the file's name. */
  print: (
    target: DocumentTarget,
    ctx: LoadContext,
  ) => Promise<{ document: PrintDocument; fileName: string }>;
  outdated?: (target: DocumentTarget, ctx: ReadContext) => Promise<boolean>;
  recordedWith?: (target: DocumentTarget, ctx: ReadContext) => Promise<RecordedWith>;
  attach?: (target: DocumentTarget, fileId: string, ctx: AttachContext) => Promise<void>;
}

function register<D>(type: DocumentType<D>): RegisteredDocument {
  return {
    purpose: type.purpose,
    fileId: type.fileId,
    async print(target, ctx) {
      const data = await type.load(target, ctx);
      return { document: await type.render(data), fileName: type.fileName(data) };
    },
    ...(type.outdated === undefined ? {} : { outdated: type.outdated }),
    ...(type.recordedWith === undefined ? {} : { recordedWith: type.recordedWith }),
    ...(type.attach === undefined ? {} : { attach: type.attach }),
  };
}

// U2 purchase orders
/** What a purchase order's PDF prints: the vendor's copy, its company and the version it prints. */
interface PurchaseOrderPrint {
  data: PurchaseOrderPrintData;
  company: CompanyPrint;
  version: PurchaseOrderPdfVersion;
  printedOn: string;
}

/** A job's version of a purchase order's PDF; any other number is a type no loader prints. */
function purchaseOrderVersion(target: DocumentTarget): PurchaseOrderPdfVersion {
  if (target.version === PO_PDF_AS_APPROVED || target.version === PO_PDF_CANCELLED) {
    return target.version;
  }
  throw new DomainError('not_found', `a purchase order has no version ${target.version}`, {
    reason: 'document_type_unknown',
  });
}

/**
 * A purchase order (U2, docs/03-roadmap-appendix/phase3.md §7.2, review R2): the vendor's copy
 * with its rates, read by the worker through its one narrow definer (`purchaseOrderForPrint`,
 * `procurement.po.print`), on the company's letterhead, never the bank account. It is stored as a
 * `purchase_order_pdf` file, which only a holder of `procurement.rate.read` opens, under an id
 * worked out from the order and the version, so approval, sending, cancelling and a person's
 * request all find or make the same file. A draft, an order never approved or a version it does
 * not print is refused for good.
 */
const purchaseOrderDocument: DocumentType<PurchaseOrderPrint> = {
  purpose: 'purchase_order_pdf',
  fileId: (_job, target) => purchaseOrderPdfFileId(target.documentId, purchaseOrderVersion(target)),
  fileName: (print) => purchaseOrderPdfFileName(print.data.order.poNo),
  load: async (target, ctx) => {
    const version = purchaseOrderVersion(target);
    // The definer is the worker's, not the reading role's: on app_user.
    const data = await executeQuery(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      (q) => purchaseOrderForPrint(q, { purchaseOrderId: target.documentId, version }),
      { name: 'print.purchase_order.load', pool: 'app_user' },
    );
    if (data === undefined) {
      throw new DomainError('not_found', `purchase order ${target.documentId} does not print`, {
        reason: 'purchase_order_missing',
      });
    }
    if (data.order.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    return { data, company: await loadCompanyLetterhead(ctx), version, printedOn: ctx.today };
  },
  render: (print) => renderPurchaseOrder(print.data, print.company, print.printedOn, print.version),
};

/** D2: a delivery challan as the template prints it, with the company's letterhead. */
interface ChallanPrint {
  data: ChallanForPrint;
  company: CompanyPrint;
  printedOn: string;
}

/** A job's version of a challan's PDF; any other number is a type no loader prints. */
function challanVersion(target: DocumentTarget): ChallanPdfVersion {
  if (target.version === CHALLAN_PDF_AS_READY || target.version === CHALLAN_PDF_CANCELLED) {
    return target.version;
  }
  throw new DomainError('not_found', `a delivery challan has no version ${target.version}`, {
    reason: 'document_type_unknown',
  });
}

function readChallan(target: DocumentTarget, ctx: ReadContext): Promise<ChallanForPrint> {
  return executeQuery(
    ctx.principal,
    { entityIds: [ctx.entityId], requestId: ctx.requestId },
    (q) => loadChallanForPrint(q, target.documentId),
    { name: 'print.challan.load' },
  );
}

const challanDocument: DocumentType<ChallanPrint> = {
  purpose: 'challan_pdf',
  // One file per request to print: a delivery that runs again finds the file it recorded.
  fileId: (job) => job.eventId,
  fileName: (print) =>
    printCopy()('challan.fileName', { number: print.data.challanNo.replaceAll('/', '-') }),
  load: async (target, ctx) => {
    const version = challanVersion(target);
    const data = await readChallan(target, ctx);
    if (data.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    if (version === CHALLAN_PDF_CANCELLED && data.state !== 'cancelled') {
      throw new DomainError('not_found', 'only a cancelled dispatch prints its challan again', {
        reason: 'dispatch_missing',
      });
    }
    return { data, company: await loadCompanyLetterhead(ctx), printedOn: ctx.today };
  },
  render: (print) => renderChallan(print.data, print.company, print.printedOn),
  // Its dispatch was cancelled before the challan printed: only the marked one is printed, by the
  // job of the cancel, so nobody is told of an earlier paper that nobody had.
  outdated: async (target, ctx) =>
    challanVersion(target) === CHALLAN_PDF_AS_READY &&
    (await readChallan(target, ctx)).state === 'cancelled',
  attach: async (target, fileId, ctx) => {
    await executeCommand(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      attachChallanPdf,
      {
        entityId: ctx.entityId,
        challanId: target.documentId,
        fileId,
        version: challanVersion(target),
      },
      { hosted: ctx.hosted },
    );
  },
};

// J10 DISCOM packs
/**
 * A PM Surya Ghar gate's pack for the electricity company (docs/03-roadmap-appendix/phase4.md
 * §8.3): read by the worker through its own definer (`app.discom_pack_for_print()`), from the
 * project's records only, on the company's letterhead (never the bank account), and attached to its
 * pack. The file's id is the pack's, so a repeated delivery records one file.
 */
const discomPackDocument: DocumentType<DiscomPackPrint> = {
  purpose: 'discom_pack_pdf',
  fileId: (_job, target) => target.documentId,
  fileName: (print) =>
    printCopy()('discomPack.fileName', {
      project: print.pack.projectNo.replaceAll('/', '-'),
      gate: printCopy()(`discomPack.gates.${print.pack.gate}`),
    }),
  load: async (target, ctx) => {
    const pack = await executeQuery(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      (q) => loadDiscomPackForPrint(q, target.documentId),
      { name: 'print.discom_pack.load' },
    );
    if (pack.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    return { pack, company: await loadCompanyLetterhead(ctx), printedOn: ctx.today };
  },
  render: (print) => renderDiscomPack(print),
  attach: async (target, fileId, ctx) => {
    await executeCommand(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      attachDiscomPack,
      { entityId: ctx.entityId, packId: target.documentId, fileId },
      { hosted: ctx.hosted },
    );
  },
};

/**
 * J11: a certificate's masked copy as the kit prints it: an image inlined, a PDF's pages drawn as
 * images (`pdf-pages.ts`, as the vault reads one); a file the store no longer holds prints as not
 * recorded.
 */
async function certificatePages(
  file: HandoverKitForPrint['certificates'][number]['file'],
  store: FileStore,
): Promise<PrintImage[] | null> {
  if (file === null) return null;
  if (IMAGE_TYPES.has(file.contentType)) {
    const image = await inlineImage(file, store);
    return image === null ? null : [image];
  }
  if (file.contentType !== 'application/pdf') return null;
  const bytes = await store.get(file.key);
  if (bytes === undefined) return null;
  const pages: PrintImage[] = [];
  for await (const page of renderPdfPages(bytes, 'jpeg')) {
    pages.push({ contentType: 'image/jpeg', base64: Buffer.from(page.image).toString('base64') });
  }
  return pages;
}

/** J11: a project's handover kit as the template prints it, with the company's letterhead. */
interface HandoverKitDocumentPrint {
  data: HandoverKitPrint;
  company: CompanyPrint;
  printedOn: string;
}

const handoverKitDocument: DocumentType<HandoverKitDocumentPrint> = {
  purpose: 'handover_kit_pdf',
  // One file per request to print: a delivery that runs again finds the file it recorded.
  fileId: (job) => job.eventId,
  fileName: (print) =>
    printCopy()('handoverKit.fileName', { number: print.data.kit.projectNo.replaceAll('/', '-') }),
  load: async (target, ctx) => {
    const kit = await executeQuery(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      (q) => loadHandoverKitForPrint(q, target.documentId),
      { name: 'print.handover_kit.load' },
    );
    if (kit.entityId !== ctx.entityId) {
      throw new DomainError('internal', 'the print loader read another company');
    }
    const certificates: HandoverKitCertificate[] = [];
    for (const c of kit.certificates) {
      certificates.push({
        requirementKey: c.requirementKey,
        pages: await certificatePages(c.file, ctx.store),
      });
    }
    return {
      data: { kit, certificates },
      company: await loadCompanyLetterhead(ctx),
      printedOn: ctx.today,
    };
  },
  render: (print) => renderHandoverKit(print.data, print.company, print.printedOn),
  attach: async (target, fileId, ctx) => {
    await executeCommand(
      ctx.principal,
      { entityIds: [ctx.entityId], requestId: ctx.requestId },
      attachHandoverKit,
      { entityId: ctx.entityId, handoverId: target.documentId, fileId },
      { hosted: ctx.hosted },
    );
  },
};

/**
 * The registered types: the proof page, the quote with its record and attach command (S1), the
 * purchase order (U2), the proforma with its own (FN1), the delivery challan (D2), the handover
 * kit (J11) and the DISCOM pack (J10).
 */
export const DOCUMENT_TYPES: Partial<Record<PdfDocumentType, RegisteredDocument>> = {
  company_letterhead_proof: register(letterheadProof),
  quote: register(quoteDocument),
  // U2 purchase orders
  purchase_order: register(purchaseOrderDocument),
  // FN1: a proforma, with its record and attach command.
  proforma: register(proformaDocument),
  // HP1: a role's one-page guide.
  role_guide: register(roleGuide),
  // D2: a dispatch's delivery challan, with its record and attach command.
  delivery_challan: register(challanDocument),
  // J11: a project's handover kit, with its handover and attach command.
  handover_kit: register(handoverKitDocument),
  // J10: a gate's pack for the electricity company, with its record and attach command.
  discom_pack: register(discomPackDocument),
};

/** The registered type of a job, or undefined for a type no loader prints yet. */
export function documentType(type: PdfDocumentType): RegisteredDocument | undefined {
  return Object.hasOwn(DOCUMENT_TYPES, type) ? DOCUMENT_TYPES[type] : undefined;
}

// Q1 labels
/** A job's sheet of labels: `kind: 'labels'` of `PdfRenderJob`. */
export type LabelsTarget = Extract<PdfRenderJob['target'], { kind: 'labels' }>;

/** A label kind the worker prints: how it reads its labels, as the worker of the sheet's company. */
export interface LabelType {
  load: (ids: readonly string[], ctx: LoadContext) => Promise<LabelPrint[]>;
}

/** A sheet's labels as the template prints them, each QR code naming its record by id. */
export function labelPrintsOf(sheet: LabelsForPrintDto): LabelPrint[] {
  if (sheet.labelKind === 'serial') {
    return sheet.labels.map((l) => ({
      kind: 'serial',
      qrPayload: labelPayload('serial', l.id),
      companyName: l.companyName,
      itemName: l.itemName,
      sku: l.sku,
      serialNo: l.serialNo,
    }));
  }
  if (sheet.labelKind === 'package') {
    return sheet.labels.map((l) => ({
      kind: 'package',
      qrPayload: labelPayload('package', l.id),
      hubName: l.hubName,
      hubCode: l.hubCode,
      challanNo: l.challanNo,
      packageNo: l.packageNo,
      packageCount: l.packageCount,
      toName: l.toName,
      place: l.place,
    }));
  }
  return sheet.labels.map((l) => ({
    kind: 'bin',
    qrPayload: labelPayload('bin', l.id),
    hubName: l.hubName,
    hubCode: l.hubCode,
    binCode: l.binCode,
  }));
}

function labelType(kind: LabelKind): LabelType {
  return {
    load: async (ids, ctx) =>
      labelPrintsOf(
        await executeQuery(
          ctx.principal,
          { entityIds: [ctx.entityId], requestId: ctx.requestId },
          (q) => loadLabelsForPrint(q, kind, ids),
          { name: 'print.labels.load' },
        ),
      ),
  };
}

/**
 * The label kinds the worker prints (docs/03-roadmap-appendix/phase3.md §7.4): serials, bins
 * and the packages of a dispatch.
 */
export const LABEL_TYPES: Record<LabelKind, LabelType> = {
  serial: labelType('serial'),
  bin: labelType('bin'),
  package: labelType('package'),
};

/**
 * A sheet of labels as the worker prints it: its PDF is stored as a `label_sheet` file (a
 * `package_label_sheet` for a dispatch's packages) under the sheet's id, which the screen that asked
 * for it waits for. A label the worker may no longer print (a bin archived or a dispatch cancelled
 * since) is left out; a sheet left with none is refused for good.
 */
export async function printLabelSheet(
  target: LabelsTarget,
  ctx: LoadContext,
): Promise<{ html: string; size: LabelSize; fileName: string; count: number }> {
  const labels = await LABEL_TYPES[target.labelKind].load(target.ids, ctx);
  if (labels.length === 0) {
    throw new DomainError('not_found', 'no label of the sheet can be printed', {
      reason: 'label_target_missing',
    });
  }
  return {
    html: await renderLabelsHtml(labels, target.size),
    size: target.size,
    fileName: printCopy()('label.fileName', { count: labels.length }),
    count: labels.length,
  };
}
