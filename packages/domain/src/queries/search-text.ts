import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

/**
 * The typed text as a `LIKE` pattern that finds it anywhere: the wildcard characters a person may
 * type (`%`, `_`) and the escape character itself match only themselves.
 */
export function containsPattern(text: string): string {
  return `%${text.replaceAll(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** The typed text as a `LIKE` pattern that finds it at the start, wildcards kept literal. */
export function startsWithPattern(text: string): string {
  return containsPattern(text).slice(1);
}

/**
 * Whether a typed text is long enough to be matched by spelling similarity as well as by its
 * letters: a trigram needs three characters, and two letters resemble far too many names.
 */
export function matchesBySimilarity(text: string): boolean {
  return text.trim().length >= 3 && phoneDigits(text) === undefined;
}

/** The digits of a text that holds nothing else but the signs people write a number with. */
function plainDigits(text: string): string | undefined {
  const digits = text.replaceAll(/[\s\-().]/g, '').replace(/^\+/, '');
  return /^\d{2,15}$/.test(digits) ? digits : undefined;
}

/**
 * The digits of a text that reads as part of a phone number (`98765`, `+91 98765 43210`,
 * `43-210`), or undefined for any other text. Spaces, dashes, dots, brackets and a leading plus are
 * how people write numbers, so they are dropped, and so are the noughts a whole number is dialled
 * with (`098765 43210`, `0091 98765 43210`); anything else means the text is a name.
 */
export function phoneDigits(text: string): string | undefined {
  return plainDigits(text)?.replace(/^0+(?=(?:91)?[1-9]\d{9}$)/, '');
}

/** The least first digits of a phone that find it: fewer begin far too many. */
const FIRST_DIGITS = 5;

/**
 * The stored numbers a text may be the start of, each as the first characters of `e164`: the first
 * digits of an Indian number, five or more, as people write or dial them (`98765`, `098765`,
 * `+91 98765`). Empty for any other text and for a whole number, which `phoneDigits()` finds by its
 * end. Digits that begin with 91 may be the country's code or the number's own.
 */
export function phoneStarts(text: string): string[] {
  const digits = plainDigits(text);
  if (digits === undefined) return [];
  const own = /^0*91(\d+)$/.exec(digits)?.[1];
  const abroad = text.trim().startsWith('+');
  if (abroad && own === undefined) return [];
  const coded = own !== undefined && (abroad || digits.startsWith('0'));
  return [own, coded ? undefined : digits.replace(/^0+/, '')].flatMap((first) =>
    first !== undefined && first.length >= FIRST_DIGITS && first.length < 10 ? [`+91${first}`] : [],
  );
}

/** The first number after every one that begins with `start`: a range the index on `e164` serves. */
export function afterStart(start: string): string {
  return `+${String(BigInt(start.slice(1)) + 1n)}`;
}

/** The digits backwards: the start of the `contact_phones.e164_reversed` of a phone they end. */
export function reversedDigits(digits: string): string {
  let out = '';
  for (const d of digits) out = d + out;
  return out;
}

/** A record with a number of its own (`WORKSHOP_DEFAULTS.numbering`), as the search names it. */
type NumberedRecord = 'quote' | 'sales_order' | 'project' | 'challan' | 'purchase_order';

/** What people call each before its number: "quote 0001", "PO 0101", "bill 12". */
const RECORD_WORDS: Record<NumberedRecord, string> = {
  quote: 'quotation|quote|q',
  sales_order: 'sales order|order|invoice|bill|so',
  project: 'project|prj',
  challan: 'delivery challan|delivery|dispatch|challan|dc',
  purchase_order: 'purchase order|po',
};

/** The word, "no" or "number" after it, and what stands before the number. */
const NAMED = Object.fromEntries(
  Object.entries(RECORD_WORDS).map(([record, words]) => [
    record,
    new RegExp(`^(?:${words})(?:\\s+(?:number|no)\\b)?[\\s.:#-]+(?=.*\\d)(.+)$`, 'i'),
  ]),
) as Record<NumberedRecord, RegExp>;

/**
 * The text to look for among the numbers of one kind of record. A number is found however its
 * signs are written: `ASH SO 2026-27 0001`, `ash-so-2026-27-0001` and `ASHSO2026270001` all read as
 * `ASH/SO/2026-27/0001`, the form it was given (`documentPrefix()`, `formatDocumentNo()`). The
 * record's own word or code may stand before a serial, which then needs no noughts: "order 1".
 * Any other text, a name among them, is looked for as it was typed.
 */
export function numberText(text: string, record: NumberedRecord): string {
  const typed = text.trim();
  const named = NAMED[record].exec(typed)?.[1];
  const { serialDigits } = WORKSHOP_DEFAULTS.numbering;
  if (named !== undefined && /^\d+$/.test(named)) return named.padStart(serialDigits, '0');
  return (
    (named === undefined ? undefined : asWritten(named, record)) ??
    asWritten(typed, record) ??
    typed
  );
}

/** A number, or a piece of one, with the signs it was given; undefined for any other text. */
function asWritten(text: string, record: NumberedRecord): string | undefined {
  const { docCodes, separator, serialDigits } = WORKSHOP_DEFAULTS.numbering;
  const plain = text.toUpperCase().replaceAll(/[^A-Z0-9]/g, '');
  const [, letters, digits] = /^([A-Z]*)(\d+)$/.exec(plain) ?? [];
  if (letters === undefined || digits === undefined) return undefined;
  const code = docCodes[record];
  if (letters !== '' && !letters.endsWith(code)) return undefined;
  const year = digits.startsWith('20');
  // A serial alone after the codes, with no year between them, is looked for alone; with the number's
  // own signs it is what it says.
  if (digits.length <= serialDigits && !year) {
    if (letters === '') return digits;
    return text.includes(separator) ? undefined : digits.padStart(serialDigits, '0');
  }
  const tail = yearAndSerial(digits, serialDigits, text !== digits);
  if (tail === undefined) return undefined;
  const company = letters.slice(0, -code.length);
  const head = letters === '' ? [] : company === '' ? [code] : [company, code];
  return [...head, ...tail].join(separator);
}

/**
 * The digits of a number with its signs taken out, as its financial year and its serial, or as much
 * of the two as was typed: from the year when they begin with one, else from the serial's end, for
 * digits that were typed with signs between them.
 */
function yearAndSerial(digits: string, serialDigits: number, signs: boolean): string[] | undefined {
  if (digits.length <= serialDigits) return [digits];
  if (digits.startsWith('20')) {
    const serial = digits.slice(6);
    const year = `${digits.slice(0, 4)}-${digits.slice(4, 6)}`;
    return serial === '' ? [year] : [year, serial];
  }
  if (!signs) return undefined;
  const years = digits.slice(0, -serialDigits);
  const year = years.length > 2 ? `${years.slice(0, -2)}-${years.slice(-2)}` : years;
  return [year, digits.slice(-serialDigits)];
}

/**
 * The number of a dispatch a text names, as its screens write it ("Dispatch 12") or bare ("12"),
 * or undefined for any other text. Nine digits at most, so it always fits the column.
 */
export function dispatchNumber(text: string): number | undefined {
  const digits = /^(?:(?:dispatch|delivery)(?:\s+(?:number|no)\b)?[\s.:#]*)?(\d{1,9})$/i.exec(
    text.trim(),
  )?.[1];
  return digits === undefined ? undefined : Number(digits);
}
