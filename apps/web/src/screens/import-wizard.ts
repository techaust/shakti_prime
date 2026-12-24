import type {
  AccountImportField,
  ImplementedImportKind,
  ImportDedupeMatch,
  ImportField,
  ImportJobDto,
  ImportJobState,
  ImportKind,
  ImportMapping,
  ImportReconciliationDto,
  ImportRowDto,
  ImportRowErrorCode,
  ImportRowState,
  ImportTemplateDto,
  ItemImportField,
  LeadImportField,
  PinCodeImportField,
  VendorImportField,
  VendorNamesakeDto,
  OpeningStockImportField,
  InstalledBaseImportField,
  PermissionKey,
  Scope,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';

// The import screen's own logic (docs/03-roadmap-appendix/backend-weeks-3-5.md §8): which step a job is at,
// the column matching form, the rows' findings and the progress line. Only types come from the
// contracts, so no schema reaches the browser; `import-wizard.test.ts` keeps the lists equal.

/**
 * What a row's status says. After an undo, a row whose change the undo leaves as it is (a customer
 * given another company, or an item or post office it changed, which names no record) still reads
 * as added, as the counts have it.
 */
export function shownRowState(
  row: Pick<ImportRowDto, 'state' | 'createdType'>,
  kind: ImplementedImportKind,
): ImportRowState {
  const stays =
    row.createdType === 'account_link' ||
    (row.createdType === null && (kind === 'items' || kind === 'pin_codes'));
  return row.state === 'rolled_back' && stays ? 'committed' : row.state;
}

/** Where a job opens: its own page, which shows the step it waits at. */
export function jobHref(job: Pick<ImportJobDto, 'entityId' | 'id'>) {
  return `/imports/${String(job.entityId)}/${job.id}` as const;
}

/** The lead fields a file column can fill, in the order the matching form offers them. */
export const LEAD_IMPORT_FIELDS = [
  'contactName',
  'phone',
  'accountName',
  'accountType',
  'preferredLanguage',
  'village',
  'siteType',
  'pin',
  'sourceCode',
  'pipelineKey',
  'referralCode',
] as const satisfies readonly LeadImportField[];

/** The customer fields of a customers file, in the order the matching form offers them. */
export const ACCOUNT_IMPORT_FIELDS = [
  'contactName',
  'phone',
  'company',
  'accountName',
  'accountType',
  'preferredLanguage',
  'village',
  'siteType',
  'pin',
] as const satisfies readonly AccountImportField[];

/** The post office fields of the India Post directory, in the order the form offers them. */
export const PIN_CODE_IMPORT_FIELDS = [
  'pin',
  'officeName',
  'taluk',
  'district',
  'state',
] as const satisfies readonly PinCodeImportField[];

/** U1: the vendor fields of a vendor list, in the order the matching form offers them. */
export const VENDOR_IMPORT_FIELDS = [
  'vendorName',
  'gstin',
  'pan',
  'addressLine',
  'city',
  'pin',
  'paymentTermsDays',
  'leadTimeDays',
  'personName',
  'personRole',
  'personPhone',
  'personEmail',
] as const satisfies readonly VendorImportField[];
/** H1: the fields of an opening stock file, in the order the form offers them. */
export const OPENING_STOCK_IMPORT_FIELDS = [
  'hub',
  'bin',
  'sku',
  'qty',
  'unitCost',
  'serialNo',
  'company',
] as const satisfies readonly OpeningStockImportField[];
/** R3: the fields of an installed base file, in the order the form offers them. */
export const INSTALLED_BASE_IMPORT_FIELDS = [
  'sku',
  'serialNo',
  'phone',
  'village',
  'deliveredOn',
  'warrantyUntil',
  'company',
] as const satisfies readonly InstalledBaseImportField[];
/** The item fields of an items file (C5), in the order the form offers them. */
export const ITEM_IMPORT_FIELDS = [
  'sku',
  'itemName',
  'category',
  'hsn',
  'unit',
  'purchaseUnit',
  'purchaseUnitFactor',
  'isSerialTracked',
  'isDcr',
  'almmRef',
  'warrantyMonths',
  'supplierWarrantyMonths',
  'barcode',
  'serialPattern',
] as const satisfies readonly ItemImportField[];

/** The fields each kind of file offers. */
export const IMPORT_FIELDS_BY_KIND: Record<ImplementedImportKind, readonly ImportField[]> = {
  leads: LEAD_IMPORT_FIELDS,
  accounts: ACCOUNT_IMPORT_FIELDS,
  pin_codes: PIN_CODE_IMPORT_FIELDS,
  vendors: VENDOR_IMPORT_FIELDS,
  // H1 stock ledger
  opening_stock: OPENING_STOCK_IMPORT_FIELDS,
  items: ITEM_IMPORT_FIELDS,
  // R3 warranty claims
  installed_base: INSTALLED_BASE_IMPORT_FIELDS,
};

/**
 * The kinds whose rows join a list every company shares, so nobody is asked for a company: the
 * vendors, the catalogue and the PIN codes. The import itself still belongs to one.
 */
const SHARED_KINDS: readonly ImportKind[] = ['vendors', 'items', 'pin_codes'];

/** Whether a person may change an import, or why not: other rights, or every company at the top. */
export type MayChange = 'yes' | 'choose_all' | 'no';

/**
 * What the person may do with an import of this kind. `allowed` are the kinds they may bring in
 * with the companies at the top (`listImportKinds()`); the shared lists need all of them chosen.
 */
export function mayChange(
  kind: ImplementedImportKind,
  allowed: readonly ImplementedImportKind[],
  can: (key: PermissionKey, scope: Scope) => boolean,
): MayChange {
  if (allowed.includes(kind)) return 'yes';
  const withAll =
    (kind === 'pin_codes' && can('imports.write', 'all')) ||
    (kind === 'items' && can('catalogue.write', 'entity'));
  return withAll ? 'choose_all' : 'no';
}

/** Whether an import of this kind fills one list for every company. */
export function isForEveryCompany(kind: ImportKind): boolean {
  return SHARED_KINDS.includes(kind);
}

/** What an import waits for or how it ended, in the words of `buying.imports.stands`. */
export interface ImportStanding {
  key:
    | 'uploaded'
    | 'mapped'
    | 'toCorrect'
    | 'ready'
    | 'nothingReady'
    | 'committing'
    | 'failed'
    | 'left'
    | 'committed'
    | 'rolled_back'
    | 'discarded';
  tone: StatusTone;
  /** The rows the words count. */
  count: number;
  /** Rows of an added file that stayed out of the list. */
  leftOut: number;
}

export function importStanding(
  job: Pick<
    ImportJobDto,
    'state' | 'validRows' | 'invalidRows' | 'skippedRows' | 'committedRows' | 'purgedAt'
  >,
): ImportStanding {
  const leftOut = job.invalidRows + job.skippedRows;
  const says = (key: ImportStanding['key'], tone: StatusTone, count = 0): ImportStanding => ({
    key,
    tone,
    count,
    leftOut,
  });
  switch (job.state) {
    case 'committed':
      return says('committed', 'success', job.committedRows);
    case 'rolled_back':
      return says('rolled_back', 'neutral');
    case 'discarded':
      return says('discarded', 'neutral');
    case 'committing':
      return says('committing', 'info');
    case 'failed':
      return says('failed', 'danger');
    default:
      // Its rows were cleared before it was finished, so there is nothing left to go on with.
      if (job.purgedAt !== null) return says('left', 'neutral');
      if (job.state === 'uploaded') return says('uploaded', 'info');
      if (job.state === 'mapped') return says('mapped', 'info');
      if (job.invalidRows > 0) return says('toCorrect', 'warning', job.invalidRows);
      return job.validRows > 0
        ? says('ready', 'accent', job.validRows)
        : says('nothingReady', 'neutral');
  }
}

/** A job's kind as the screens treat it; a kind not built yet reads as leads, which it cannot be. */
export function screenKind(kind: ImportKind): ImplementedImportKind {
  return kind === 'accounts' ||
    kind === 'pin_codes' ||
    kind === 'opening_stock' ||
    kind === 'items' ||
    kind === 'vendors' ||
    kind === 'installed_base'
    ? kind
    : 'leads';
}

/** Fields a value chosen on screen can fill for every row whose cell is empty. */
const DEFAULTABLE_FIELDS = [
  'pipelineKey',
  'accountType',
  'preferredLanguage',
  'siteType',
  'sourceCode',
] as const satisfies readonly LeadImportField[];
export type DefaultableField = (typeof DEFAULTABLE_FIELDS)[number];

/** The fields each kind lets a value fill for every row (`defaults` of its mapping). */
const DEFAULTABLE_BY_KIND: Record<ImplementedImportKind, readonly DefaultableField[]> = {
  leads: DEFAULTABLE_FIELDS,
  accounts: ['accountType', 'preferredLanguage', 'siteType'],
  pin_codes: [],
  vendors: [],
  opening_stock: [],
  items: [],
  installed_base: [],
};

export function isDefaultable(
  field: ImportField,
  kind: ImplementedImportKind = 'leads',
): field is DefaultableField {
  return (DEFAULTABLE_BY_KIND[kind] as readonly string[]).includes(field);
}

/** The four steps of an import, as the step list names them. */
export const IMPORT_STEPS = ['upload', 'map', 'check', 'add'] as const;
export type ImportStep = (typeof IMPORT_STEPS)[number];

/** The states with a place among the steps: an import thrown away has none, and its page shows none. */
export type ImportStepState = Exclude<ImportJobState, 'discarded'>;

/** The step a job in this state is waiting at; a finished job stays on the last step. */
export function stepOf(state: ImportStepState): ImportStep {
  switch (state) {
    case 'uploaded':
      return 'map';
    case 'mapped':
    case 'previewed':
      return 'check';
    default:
      return 'add';
  }
}

/** Whether a step is behind the job, is where it waits, or is still to come. */
export function stepStatus(step: ImportStep, state: ImportStepState): 'done' | 'current' | 'next' {
  const finished = state === 'committed' || state === 'rolled_back';
  const at = IMPORT_STEPS.indexOf(stepOf(state));
  const index = IMPORT_STEPS.indexOf(step);
  if (index < at || (finished && index === at)) return 'done';
  return index === at ? 'current' : 'next';
}

/** The matching form as the person fills it: a file column per field, and values for empty cells. */
export interface MappingDraft {
  columns: Partial<Record<ImportField, string>>;
  defaults: Partial<Record<DefaultableField, string>>;
}

const normalise = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]/g, '');

/**
 * Headings people give each field in their spreadsheets, compared without case or spaces, and the
 * field's own name in the catalogue, which heads its column in the ready-made file
 * (`import-ready-file.ts`), so that file is matched as it stands.
 */
const HEADINGS: Record<ImportField, readonly string[]> = {
  contactName: ['name', 'customername', 'customer', 'contactname', 'contact', 'farmername'],
  phone: ['mobile', 'mobileno', 'mobilenumber', 'phone', 'phoneno', 'phonenumber', 'contactno'],
  accountName: [
    'farmname',
    'businessname',
    'firmname',
    'company',
    'accountname',
    'farmorbusinessname',
  ],
  accountType: ['customertype', 'type', 'accounttype'],
  preferredLanguage: ['language', 'preferredlanguage'],
  village: ['village', 'town', 'villagetown', 'city', 'place'],
  siteType: ['sitetype', 'kindofsite'],
  pin: ['pin', 'pincode', 'postalcode'],
  sourceCode: ['source', 'leadsource'],
  pipelineKey: ['pipeline', 'lineofbusiness'],
  referralCode: ['referralcode', 'partnercode', 'refcode'],
  company: ['company', 'companycode', 'ourcompany', 'sellingcompany', 'brand'],
  officeName: ['officename', 'office', 'postoffice', 'poname'],
  taluk: ['taluk', 'taluka', 'tehsil', 'tahsil', 'subdistrict'],
  district: ['district', 'districtname'],
  state: ['state', 'statename', 'statecode'],
  // U1 vendors.
  vendorName: ['vendor', 'vendorname', 'supplier', 'suppliername', 'party', 'partyname'],
  gstin: ['gstin', 'gst', 'gstno', 'gstnumber', 'gstinno'],
  pan: ['pan', 'panno', 'pannumber'],
  addressLine: ['address', 'addressline', 'address1', 'street'],
  city: ['city', 'town', 'citytown', 'townorcity'],
  paymentTermsDays: [
    'paymentterms',
    'paymenttermsdays',
    'paymenttermsindays',
    'creditdays',
    'credit',
  ],
  leadTimeDays: ['leadtime', 'leadtimedays', 'deliverydays', 'deliverytime', 'deliverytimeindays'],
  personName: ['contactperson', 'person', 'personname', 'contactname', 'personsname'],
  personRole: ['designation', 'role', 'personrole', 'personsrole'],
  personPhone: [
    'mobile',
    'mobileno',
    'mobilenumber',
    'phone',
    'phoneno',
    'contactno',
    'personsmobilenumber',
  ],
  personEmail: ['email', 'emailid', 'mail', 'personsemail'],
  // H1 opening stock
  hub: ['hub', 'hubcode', 'godown', 'warehouse', 'site'],
  bin: ['bin', 'bincode', 'rack', 'location'],
  qty: ['qty', 'quantity', 'stock', 'balance', 'closingstock'],
  unitCost: ['cost', 'unitcost', 'rate', 'costperunit', 'value'],
  serialNo: ['serial', 'serialno', 'serialnumber', 'slno'],
  // R3: the installed base's dates.
  deliveredOn: [
    'deliveredon',
    'deliverydate',
    'dateofdelivery',
    'installedon',
    'installationdate',
    'saledate',
    'dateofsale',
  ],
  warrantyUntil: [
    'warrantyuntil',
    'warrantyupto',
    'warrantytill',
    'warrantyend',
    'warrantyenddate',
    'warrantyexpiry',
  ],
  sku: ['sku', 'itemcode', 'code', 'productcode', 'partno', 'partnumber', 'stockcode'],
  itemName: ['itemname', 'item', 'name', 'productname', 'product', 'description'],
  category: ['category', 'itemcategory', 'productcategory'],
  hsn: ['hsn', 'hsncode', 'hsnsac'],
  unit: ['unit', 'uom', 'stockunit', 'units'],
  purchaseUnit: ['purchaseunit', 'buyingunit', 'purchaseuom', 'unititisboughtin'],
  purchaseUnitFactor: [
    'purchaseunitfactor',
    'factor',
    'conversion',
    'conversionfactor',
    'perpurchaseunit',
    'stockunitsinoneboughtunit',
  ],
  // Not "Serial" or "Serial number": price sheets head their row count so, and a column of
  // serial numbers is no yes or no.
  isSerialTracked: ['serialtracked', 'serialised', 'serialized', 'serialnumberoneachpiece'],
  isDcr: ['dcr', 'madewithindiancellsdcr'],
  almmRef: ['almm', 'almmref', 'almmlisting'],
  warrantyMonths: [
    'warranty',
    'warrantymonths',
    'customerwarranty',
    'monthsofwarrantytothecustomer',
  ],
  supplierWarrantyMonths: [
    'supplierwarranty',
    'supplierwarrantymonths',
    'vendorwarranty',
    'monthsofthesupplierswarranty',
  ],
  barcode: ['barcode', 'ean', 'upc', 'gtin'],
  serialPattern: ['serialpattern', 'serialformat', 'shapeofitsserialnumbers'],
};

/**
 * A first guess at the matching from the file's headings. Each column is used for one field at
 * most, and a heading nobody recognises is left for the person to choose. In a customers file a
 * `Company` column names the company each customer deals with, so it is matched to that first.
 */
export function guessColumns(
  columns: readonly string[],
  kind: ImplementedImportKind = 'leads',
): MappingDraft['columns'] {
  const guessed: MappingDraft['columns'] = {};
  const used = new Set<string>();
  const fields = IMPORT_FIELDS_BY_KIND[kind];
  const order = kind === 'accounts' ? ['company' as const, ...fields] : fields;
  for (const field of order) {
    if (guessed[field] !== undefined) continue;
    const match = columns.find((c) => !used.has(c) && HEADINGS[field].includes(normalise(c)));
    if (match !== undefined) {
      guessed[field] = match;
      used.add(match);
    }
  }
  return guessed;
}

/** The form's starting point: the job's saved matching, or a guess from the headings. */
export function initialDraft(
  job: Pick<ImportJobDto, 'mapping' | 'columns'> & { kind?: ImportKind },
): MappingDraft {
  if (job.mapping !== null) return draftOf(job.mapping);
  return { columns: guessColumns(job.columns, screenKind(job.kind ?? 'leads')), defaults: {} };
}

function draftOf(mapping: ImportMapping): MappingDraft {
  const defaults: MappingDraft['defaults'] = {};
  for (const field of DEFAULTABLE_FIELDS) {
    const value = mapping.defaults[field];
    if (value !== undefined) defaults[field] = value;
  }
  return { columns: { ...mapping.columns }, defaults };
}

/** The field a column of the file fills in this draft, if any. */
export function fieldOfColumn(draft: MappingDraft, column: string): ImportField | undefined {
  return (Object.keys(draft.columns) as ImportField[]).find((f) => draft.columns[f] === column);
}

/**
 * The draft with `column` filling `field`, or nothing when `field` is empty. A column fills one
 * field and a field is filled by one column, so a field another column filled is taken from it.
 */
export function withField(
  draft: MappingDraft,
  column: string,
  field: ImportField | '',
): MappingDraft {
  const columns = Object.fromEntries(
    Object.entries(draft.columns).filter(([f, c]) => c !== column && f !== field),
  ) as MappingDraft['columns'];
  return { ...draft, columns: field === '' ? columns : { ...columns, [field]: column } };
}

/** How many columns and values two drafts differ in. */
export function draftChanges(a: MappingDraft, b: MappingDraft, columns: readonly string[]): number {
  return (
    columns.filter((column) => fieldOfColumn(a, column) !== fieldOfColumn(b, column)).length +
    DEFAULTABLE_FIELDS.filter((field) => a.defaults[field] !== b.defaults[field]).length
  );
}

/**
 * The layout a file is matched by on its own: the one saved last whose every column the file has,
 * so that the next file of the same shape needs no matching.
 */
export function fittingTemplate(
  templates: readonly ImportTemplateDto[],
  columns: readonly string[],
): ImportTemplateDto | undefined {
  return templates
    .filter((x) => {
      const named = Object.values(x.mapping.columns);
      return named.length > 0 && named.every((column) => columns.includes(column));
    })
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

/** The draft with `value` for rows whose `field` is empty, or no value when `value` is empty. */
export function withDefault(
  draft: MappingDraft,
  field: DefaultableField,
  value: string,
): MappingDraft {
  const defaults = Object.fromEntries(
    Object.entries(draft.defaults).filter(([f]) => f !== field),
  ) as MappingDraft['defaults'];
  return { ...draft, defaults: value === '' ? defaults : { ...defaults, [field]: value } };
}

/**
 * A saved layout applied to this file: a column the file lacks (the layout came from another
 * file) is left unmatched, for the person to choose.
 */
export function draftForFile(mapping: ImportMapping, columns: readonly string[]): MappingDraft {
  const draft = draftOf(mapping);
  return {
    ...draft,
    columns: Object.fromEntries(
      Object.entries(draft.columns).filter(([, column]) => columns.includes(column)),
    ),
  };
}

/** Why a field of the matching form cannot be sent yet, keyed to `imports.map.problems`. */
export type MappingProblem = 'columnRequired' | 'columnRepeated' | 'pipelineRequired';

/** The columns each kind must take from the file. */
export const REQUIRED_COLUMNS: Record<ImplementedImportKind, readonly ImportField[]> = {
  leads: ['contactName', 'phone'],
  accounts: ['contactName', 'phone'],
  pin_codes: ['pin', 'officeName', 'district'],
  vendors: ['vendorName'],
  // H1 stock ledger
  opening_stock: ['hub', 'bin', 'sku', 'qty', 'unitCost'],
  items: ['sku'],
  // R3 warranty claims
  installed_base: ['sku', 'serialNo', 'phone', 'deliveredOn'],
};

/**
 * The problems the contract would refuse, found before anything is sent: the columns the kind
 * needs (a lead's or customer's name and phone; an office's PIN, name and district), a lead's
 * pipeline from a column or a value for every row, and a column filling one field only.
 */
export function mappingProblems(
  draft: MappingDraft,
  kind: ImplementedImportKind = 'leads',
): Partial<Record<ImportField, MappingProblem>> {
  const problems: Partial<Record<ImportField, MappingProblem>> = {};
  const seen = new Map<string, number>();
  for (const column of Object.values(draft.columns)) seen.set(column, (seen.get(column) ?? 0) + 1);
  for (const field of IMPORT_FIELDS_BY_KIND[kind]) {
    const column = draft.columns[field];
    if (column !== undefined && (seen.get(column) ?? 0) > 1) problems[field] = 'columnRepeated';
  }
  for (const field of REQUIRED_COLUMNS[kind]) {
    if (draft.columns[field] === undefined) problems[field] = 'columnRequired';
  }
  if (
    kind === 'leads' &&
    draft.columns.pipelineKey === undefined &&
    draft.defaults.pipelineKey === undefined
  ) {
    problems.pipelineKey = 'pipelineRequired';
  }
  return problems;
}

/** The matching as `imports.job.map` takes it, with no empty entries and only the kind's fields. */
export function mappingOf(
  draft: MappingDraft,
  kind: ImplementedImportKind = 'leads',
): {
  columns: Partial<Record<ImportField, string>>;
  defaults: Partial<Record<DefaultableField, string>>;
} {
  const columns: Partial<Record<ImportField, string>> = {};
  for (const field of IMPORT_FIELDS_BY_KIND[kind]) {
    const column = draft.columns[field];
    if (column !== undefined && column !== '') columns[field] = column;
  }
  const defaults: Partial<Record<DefaultableField, string>> = {};
  for (const field of DEFAULTABLE_BY_KIND[kind]) {
    // A column wins over a value for every row only where the cell is filled; both may be given.
    const value = draft.defaults[field];
    if (value !== undefined && value !== '') defaults[field] = value;
  }
  return { columns, defaults };
}

function sameMapping(a: ReturnType<typeof mappingOf>, b: ReturnType<typeof mappingOf>): boolean {
  const same = (x: Record<string, string>, y: Record<string, string>) => {
    const keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]);
  };
  return same(a.columns, b.columns) && same(a.defaults, b.defaults);
}

/**
 * The `imports.job.map` input: a saved layout used as it stands is sent by its id, so the job
 * records which layout it followed; anything else is sent as a matching, saved under a new name
 * when one is given.
 */
export function buildMapInput(args: {
  entityId: number;
  jobId: string;
  draft: MappingDraft;
  template: ImportTemplateDto | undefined;
  saveAs: string;
  kind?: ImplementedImportKind;
}): Record<string, unknown> {
  const kind = args.kind ?? 'leads';
  const mapping = mappingOf(args.draft, kind);
  const ref = { entityId: args.entityId, jobId: args.jobId };
  const name = args.saveAs.trim();
  if (
    args.template !== undefined &&
    name === '' &&
    sameMapping(mapping, mappingOf(draftOf(args.template.mapping), kind))
  ) {
    return { ...ref, templateId: args.template.id };
  }
  return { ...ref, mapping, ...(name === '' ? {} : { saveAsTemplate: { name } }) };
}

/** The parts of a file the rows are looked at in, each a filter of the rows query. */
export const ROW_VIEWS = [
  'attention',
  'suggested',
  'valid',
  'committed',
  'taken_back',
  'skipped',
] as const;
export type RowView = (typeof ROW_VIEWS)[number];

/** The rows query's filter for a view. */
export function rowFilterOf(view: RowView): { state: ImportRowState } | { suggested: true } {
  switch (view) {
    case 'attention':
      return { state: 'invalid' };
    case 'suggested':
      return { suggested: true };
    case 'taken_back':
      return { state: 'rolled_back' };
    default:
      return { state: view };
  }
}

/** A part of the file's rows and how many it holds. */
export interface RowPart {
  view: RowView;
  count: number;
}

/**
 * The parts of a file whose rows were checked, in the order they are worth looking at: what a
 * person has to do comes first until the rows are added, and what was added first after. A part
 * with no rows is left out, but for the ready ones before anything is added.
 */
export function rowParts(
  job: Pick<ImportJobDto, 'state' | 'totalRows' | 'invalidRows' | 'skippedRows'>,
  counts: Pick<ImportReconciliationDto, 'created' | 'attached' | 'undone' | 'suggested'>,
): RowPart[] {
  const moved = counts.created + counts.attached + counts.undone;
  const attention = { view: 'attention' as const, count: job.invalidRows };
  const skipped = { view: 'skipped' as const, count: job.skippedRows };
  const waiting = {
    view: 'valid' as const,
    count: job.totalRows - job.invalidRows - job.skippedRows - moved,
  };
  if (job.state === 'previewed') {
    const parts = [attention, { view: 'suggested' as const, count: counts.suggested }];
    return [
      ...parts.filter((part) => part.count > 0),
      waiting,
      ...(skipped.count > 0 ? [skipped] : []),
    ];
  }
  const added = {
    view: job.state === 'rolled_back' ? 'taken_back' : 'committed',
    count: moved,
  } as const;
  // Where adding stopped, the rows that did not go in are what the person came to see.
  const parts =
    job.state === 'failed'
      ? [attention, waiting, added, skipped]
      : [added, attention, waiting, skipped];
  return parts.filter((part) => part.count > 0);
}

/**
 * The two fields that name a row in the check step, with their headings under
 * `imports.check.columns`. Every kind is here, so a kind added later says how its rows read before
 * it compiles.
 */
export const ROW_NAMING = {
  leads: { first: 'contactName', firstHeader: 'name', second: 'phone', secondHeader: 'phone' },
  accounts: { first: 'contactName', firstHeader: 'name', second: 'phone', secondHeader: 'phone' },
  vendors: { first: 'vendorName', firstHeader: 'vendor', second: 'gstin', secondHeader: 'gstin' },
  // H1: an opening stock row reads as its item code and quantity.
  opening_stock: { first: 'sku', firstHeader: 'sku', second: 'qty', secondHeader: 'quantity' },
  items: { first: 'itemName', firstHeader: 'item', second: 'sku', secondHeader: 'sku' },
  // R3: a sold product reads as its serial number and its customer's mobile number.
  installed_base: {
    first: 'serialNo',
    firstHeader: 'serial',
    second: 'phone',
    secondHeader: 'phone',
  },
  pin_codes: { first: 'officeName', firstHeader: 'office', second: 'pin', secondHeader: 'pin' },
} as const satisfies Record<
  ImplementedImportKind,
  { first: ImportField; firstHeader: string; second: ImportField; secondHeader: string }
>;

/** Fields a file answers with yes or no. */
const YES_NO_FIELDS: readonly string[] = ['isSerialTracked', 'isDcr'];

/**
 * The catalogue key, under `imports`, of the sentence for a problem of a row. A missing or unknown
 * value names the choices of the matching step only where that step offers them for the kind;
 * anywhere else the person corrects the file.
 */
export function rowProblemKey(
  kind: ImplementedImportKind,
  field: ImportField | 'row',
  code: ImportRowErrorCode,
): `rowErrors.${ImportRowErrorCode}` | `fileErrors.${'required' | 'invalid' | 'yesNo'}` {
  if (code !== 'required' && code !== 'invalid') return `rowErrors.${code}`;
  if (field !== 'row' && isDefaultable(field, kind)) return `rowErrors.${code}`;
  if (code === 'invalid' && YES_NO_FIELDS.includes(field)) return 'fileErrors.yesNo';
  return `fileErrors.${code}`;
}

/** One thing to say about a row, in the order the grid lists them. */
export type RowFinding =
  | { kind: 'error'; field: ImportField | 'row'; code: ImportRowErrorCode }
  | { kind: 'sameAsRow'; rowNo: number; site?: FoldedSite }
  | { kind: 'linked'; name: string | undefined; site?: FoldedSite }
  | { kind: 'customer'; name: string | undefined; matchedBy: ImportDedupeMatch }
  | { kind: 'vendor'; vendor: VendorNamesakeDto | undefined }
  | { kind: 'sameNameRow'; rowNo: number };

/** What became of a repeated or linked customers row's site (`ImportDedupeDto.site`). */
export type FoldedSite = NonNullable<NonNullable<ImportRowDto['dedupe']>['site']>;

/**
 * A row's findings: what is wrong with it, then the customer a customers row is added to, then
 * who it may already be (the customer it is added to is not suggested again): a customer, or, for a
 * vendors row with no GSTIN, the vendors and the other row of its name. A record the person may not
 * see has no name here. Once a row is added or taken back there is nothing left to decide, so who it
 * may be is said no more.
 */
export function rowFindings(
  row: Pick<ImportRowDto, 'state' | 'errors' | 'dedupe'>,
  customers: Readonly<Record<string, string>>,
  vendors: Readonly<Record<string, VendorNamesakeDto>> = {},
): RowFinding[] {
  const findings: RowFinding[] = row.errors.map((e) => ({
    kind: 'error' as const,
    field: e.field,
    code: e.code,
  }));
  if (row.dedupe !== null) {
    if (row.dedupe.inFileRowNo !== null) {
      const site = row.dedupe.site;
      findings.push({
        kind: 'sameAsRow',
        rowNo: row.dedupe.inFileRowNo,
        ...(site === undefined ? {} : { site }),
      });
    }
    const seen = new Set<string>();
    const linkedTo = row.dedupe.linkedTo;
    if (linkedTo !== undefined) {
      seen.add(linkedTo);
      const site = row.dedupe.site;
      findings.push({
        kind: 'linked',
        name: customers[linkedTo],
        ...(site === undefined ? {} : { site }),
      });
    }
    if (row.state === 'committed' || row.state === 'rolled_back') return findings;
    for (const match of row.dedupe.existing) {
      if (seen.has(match.accountId)) continue;
      seen.add(match.accountId);
      findings.push({
        kind: 'customer',
        name: customers[match.accountId],
        matchedBy: match.matchedBy,
      });
    }
    for (const id of row.dedupe.vendors ?? []) {
      findings.push({ kind: 'vendor', vendor: vendors[id] });
    }
    if (row.dedupe.sameNameRowNo !== undefined) {
      findings.push({ kind: 'sameNameRow', rowNo: row.dedupe.sameNameRowNo });
    }
  }
  return findings;
}

/** What the file said for one field of a row, through the job's matching; empty when unmatched. */
export function rowValue(
  row: Pick<ImportRowDto, 'raw'>,
  mapping: ImportMapping | null,
  field: ImportField,
): string {
  const column = mapping?.columns[field];
  return column === undefined ? '' : (row.raw[column] ?? '').trim();
}

/** How far a commit has come: the rows added out of the rows ready to add. */
export function commitProgress(job: Pick<ImportJobDto, 'validRows' | 'committedRows'>): {
  done: number;
  total: number;
  percent: number;
} {
  const total = job.validRows;
  const done = Math.min(job.committedRows, total);
  return { done, total, percent: total === 0 ? 100 : Math.floor((done * 100) / total) };
}

/** How long adding may show no progress before the screen offers to carry on. */
export const STALL_AFTER_MS = 90_000;

/** No progress since `lastChangeAt`, for longer than a batch takes: offer to carry on. */
export function isStalled(lastChangeAt: number, now: number): boolean {
  return now - lastChangeAt > STALL_AFTER_MS;
}

/** The rows of the batch that failed, counted in ready rows from 1, for the failure sentence. */
export function failedBatchRange(
  failedBatch: number,
  batchSize: number,
): { from: number; to: number } {
  return { from: (failedBatch - 1) * batchSize + 1, to: failedBatch * batchSize };
}

/** The limits of one file, as the upload form states them and checks them first. */
export interface UploadLimits {
  maxFileBytes: number;
  maxRows: number;
}

const ACCEPTED = /\.(csv|xlsx)$/i;

/**
 * A file the upload would refuse anyway, found before its bytes are sent: empty, too big, or not
 * a CSV or .xlsx file by its name. The answer is an `errors.*` key; the server checks again.
 */
export function fileProblem(
  file: { name: string; size: number },
  limits: UploadLimits,
): 'import_file_empty' | 'import_file_too_large' | 'import_file_type' | undefined {
  if (file.size === 0) return 'import_file_empty';
  if (file.size > limits.maxFileBytes) return 'import_file_too_large';
  if (!ACCEPTED.test(file.name)) return 'import_file_type';
  return undefined;
}

/** The limits in the words the upload form uses: whole megabytes and rows grouped the Indian way. */
export function limitsInWords(limits: UploadLimits): { megabytes: number; rows: string } {
  return {
    megabytes: Math.floor(limits.maxFileBytes / (1024 * 1024)),
    rows: new Intl.NumberFormat('en-IN').format(limits.maxRows),
  };
}

export { formatCount } from './format';

/** A file's size in words: kilobytes below one megabyte, else megabytes to one place. */
export function fileSize(bytes: number): { unit: 'kb' | 'mb'; value: string } {
  if (bytes < 1024 * 1024)
    return { unit: 'kb', value: String(Math.max(1, Math.ceil(bytes / 1024))) };
  return { unit: 'mb', value: (bytes / (1024 * 1024)).toFixed(1) };
}

/** The types an import file is uploaded as: a CSV file or an Excel workbook. */
export const IMPORT_CONTENT_TYPES = [
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

/**
 * The type an import file is uploaded as, known by its name: a computer with Excel calls a CSV
 * file `application/vnd.ms-excel`, and some browsers give a file no type at all. Anything else
 * keeps the browser's guess, which the uploader then refuses.
 */
export function importContentType(file: { name: string; type: string }): string {
  if (/\.csv$/i.test(file.name)) return IMPORT_CONTENT_TYPES[0];
  if (/\.xlsx$/i.test(file.name)) return IMPORT_CONTENT_TYPES[1];
  return file.type;
}
