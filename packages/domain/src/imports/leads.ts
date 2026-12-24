import {
  CreateLeadInput,
  type ImportRowErrorDto,
  type LeadImportField,
  type LeadImportMapping,
} from '@shakti/contracts';

/** What the preview found for one row of a leads file. */
export type LeadRowCheck =
  | { state: 'valid'; input: CreateLeadInput; phone: string; errors: [] }
  | { state: 'invalid'; input: null; phone: null; errors: ImportRowErrorDto[] };

/** The pipelines and lead sources a row may name, as the caller sees them. */
export interface LeadRowLookups {
  pipelineKeys: ReadonlySet<string>;
  sourceCodes: ReadonlySet<string>;
  /** The caller holds `sales.credit.write` at company scope, so a row may add a dealer (DOM-1). */
  mayMakeDealer: boolean;
  /**
   * The file's referral codes, in capitals, that an active partner of the company has
   * (`app.referral_partner_for_code()`); a row's code outside it is refused.
   */
  referralCodes: ReadonlySet<string>;
}

/** Lead sources a file row falls back to when it names none. */
export const IMPORT_SOURCE_CODE = 'import';

/** `Referral partner`, `referral-partner` and `REFERRAL_PARTNER` all read as `referral_partner`. */
export function enumWord(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

const LANGUAGES: Readonly<Record<string, string>> = {
  hinglish: 'hinglish',
  hindi: 'hinglish',
  en: 'en',
  english: 'en',
};

/** Where an input path points among the fields a file can fill. */
const FIELD_OF_PATH: Readonly<Record<string, LeadImportField>> = {
  'contact.name': 'contactName',
  'contact.phone': 'phone',
  'contact.preferredLanguage': 'preferredLanguage',
  'account.type': 'accountType',
  'account.name': 'accountName',
  'site.type': 'siteType',
  'site.village': 'village',
  'site.pin': 'pin',
  pipelineKey: 'pipelineKey',
  sourceCode: 'sourceCode',
  referralCode: 'referralCode',
};

/**
 * One file row as `crm.lead.create` input: each field from its mapped column, or the mapping's
 * default when the column is not mapped or the cell is blank. A site is added when the row
 * gives a village or a PIN, and the referral code when its cell has one; imports record no
 * consent, which needs its own evidence.
 */
export function leadCandidate(
  raw: Readonly<Record<string, string>>,
  mapping: LeadImportMapping,
  entityId: number,
): Record<string, unknown> {
  const cell = (field: LeadImportField): string | undefined => {
    const column = mapping.columns[field];
    const value = column === undefined ? '' : (raw[column] ?? '').trim();
    return value === '' ? undefined : value;
  };
  const defaults = mapping.defaults;
  const accountType = cell('accountType');
  const language = cell('preferredLanguage');
  const siteType = cell('siteType');
  const village = cell('village');
  const pin = cell('pin');
  const accountName = cell('accountName');
  const referralCode = cell('referralCode');
  const candidate: Record<string, unknown> = {
    entityId,
    pipelineKey: cell('pipelineKey') ?? defaults.pipelineKey,
    contact: {
      name: cell('contactName'),
      phone: cell('phone'),
      preferredLanguage:
        language === undefined
          ? (defaults.preferredLanguage ?? 'hinglish')
          : (LANGUAGES[enumWord(language)] ?? language),
    },
    account: {
      type:
        accountType === undefined ? (defaults.accountType ?? 'household') : enumWord(accountType),
      ...(accountName === undefined ? {} : { name: accountName }),
    },
    sourceCode: cell('sourceCode') ?? defaults.sourceCode ?? IMPORT_SOURCE_CODE,
    ...(referralCode === undefined ? {} : { referralCode }),
  };
  if (village !== undefined || pin !== undefined) {
    candidate.site = {
      type: siteType === undefined ? defaults.siteType : enumWord(siteType),
      village,
      ...(pin === undefined ? {} : { pin }),
    };
  }
  return candidate;
}

function valueAt(candidate: Record<string, unknown>, path: readonly PropertyKey[]): unknown {
  let at: unknown = candidate;
  for (const key of path) {
    if (at === null || typeof at !== 'object') return undefined;
    at = (at as Record<PropertyKey, unknown>)[key];
  }
  return at;
}

/**
 * Checks one row through the same input the command uses (design §8), plus the pipeline and
 * source lists and the company's referral codes, and answers the command input or the row's
 * findings, one per field.
 */
export function checkLeadRow(
  raw: Readonly<Record<string, string>>,
  mapping: LeadImportMapping,
  entityId: number,
  lookups: LeadRowLookups,
): LeadRowCheck {
  const candidate = leadCandidate(raw, mapping, entityId);
  const errors = new Map<string, ImportRowErrorDto>();
  const add = (error: ImportRowErrorDto) => {
    if (!errors.has(error.field)) errors.set(error.field, error);
  };

  const parsed = CreateLeadInput.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = FIELD_OF_PATH[issue.path.join('.')] ?? 'row';
      if (valueAt(candidate, issue.path) === undefined) add({ field, code: 'required' });
      else if (field === 'phone') add({ field, code: 'phone_invalid' });
      else if (issue.code === 'too_big') add({ field, code: 'too_long' });
      else add({ field, code: 'invalid' });
    }
  }
  const pipelineKey = candidate.pipelineKey;
  if (typeof pipelineKey === 'string' && !lookups.pipelineKeys.has(pipelineKey)) {
    add({ field: 'pipelineKey', code: 'pipeline_unknown' });
  }
  const sourceCode = candidate.sourceCode;
  if (typeof sourceCode === 'string' && !lookups.sourceCodes.has(sourceCode)) {
    add({ field: 'sourceCode', code: 'source_unknown' });
  }
  if (parsed.success && parsed.data.account?.type === 'dealer' && !lookups.mayMakeDealer) {
    add({ field: 'accountType', code: 'dealer_needs_executive' });
  }
  const code = parsed.success ? parsed.data.referralCode : undefined;
  if (code !== undefined && !lookups.referralCodes.has(code.toUpperCase())) {
    add({ field: 'referralCode', code: 'referral_code_unknown' });
  }

  if (!parsed.success || errors.size > 0) {
    return { state: 'invalid', input: null, phone: null, errors: [...errors.values()] };
  }
  const phone = parsed.data.contact?.phone ?? '';
  return { state: 'valid', input: parsed.data, phone, errors: [] };
}

/** What a compared name leaves out: all but letters, marks and digits, and what nobody sees. */
const NOT_COMPARED = /(?:\p{Default_Ignorable_Code_Point}|[^\p{Alphabetic}\p{M}\p{Nd}])+/gu;

const DIGIT = /^\p{Nd}$/u;

/** A digit of any script as 0 to 9: Unicode keeps the ten of a script together, from its zero. */
function romanDigit(digit: string): string {
  const at = digit.codePointAt(0) ?? 0;
  let first = at;
  while (DIGIT.test(String.fromCodePoint(first - 1))) first -= 1;
  return String((at - first) % 10);
}

/**
 * A name or village as the dedupe compares it: small letters, with spaces and punctuation dropped,
 * so `Ram Lal`, `RAMLAL` and `Ram-Lal.` agree. The letters, vowel signs and digits of every script
 * stay, in one Unicode form and each digit as 0 to 9, so a name in Hindi script is compared as
 * well, and Sector 5 is one village whichever way its 5 is typed. The database side keeps
 * the same (`app.match_key()`, which the stored `contacts.name_key` and `customer_sites.village_key`
 * use), and `import-names.test.ts` compares the two; a value with nothing left is not compared.
 *
 * Each capital is put in small letters by itself, as the database does: over a whole word some
 * letters come out by where they stand.
 */
export function matchKey(value: string | undefined | null): string {
  return (value ?? '')
    .replace(/[^\P{Nd}0-9]/gu, romanDigit)
    .normalize('NFD')
    .replace(/\p{Changes_When_Lowercased}/gu, (capital) => capital.toLowerCase())
    .replace(NOT_COMPARED, '')
    .normalize('NFC');
}

/** The name and village of a valid row, as compared keys; null when the row has no village. */
export function nameVillageKey(input: CreateLeadInput): { name: string; village: string } | null {
  const name = matchKey(input.contact?.name);
  const village = matchKey(input.site?.village);
  return name === '' || village === '' ? null : { name, village };
}

/**
 * Earlier rows of the same file with the same phone: the first keeps its place and each repeat
 * points back at it, so one person is not imported twice from one file.
 */
export function firstRowByPhone(
  rows: readonly { rowNo: number; phone: string | null }[],
): Map<number, number> {
  const first = new Map<string, number>();
  const repeats = new Map<number, number>();
  for (const { rowNo, phone } of rows) {
    if (phone === null) continue;
    const earlier = first.get(phone);
    if (earlier === undefined) first.set(phone, rowNo);
    else repeats.set(rowNo, earlier);
  }
  return repeats;
}
