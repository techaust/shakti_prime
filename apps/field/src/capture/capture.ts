import type { SyncEngine } from '../sync/engine';

/**
 * F4's work on the phone (docs/03-roadmap-appendix/phase4.md §8.5, PRD FLD-01): a check-in with
 * its selfie, and an expense claim with a receipt photo on each line, each made offline as a
 * photo kept on the phone and a command in the outbox that names it; the outbox holds the command
 * until the photo is uploaded, then sends it with the office's file id. The screens call these;
 * the office decides, and a check-in outside the geofence is recorded for review, never refused.
 * The check-in itself is made in `check-in.ts`.
 */

export type CheckInType = 'office_in' | 'office_out' | 'site_in' | 'site_out';
export type ExpenseCategory = 'travel' | 'fuel' | 'food' | 'site_purchase';
export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'travel',
  'fuel',
  'food',
  'site_purchase',
];

/** A photo the camera took, read once for its size and SHA-256 before it is kept. */
export interface TakenPhoto {
  uri: string;
  contentType: string;
  size: number;
  sha256: string;
}

export interface Position {
  lat: number;
  lng: number;
  accuracyM: number;
}

export interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
}

/** The phone's own reading of a check-in against the nearest place, before the office's. */
export interface Measured {
  place: Place | null;
  distanceM: number | null;
  /** Outside the geofence, a fix less precise than it, or no place: the office marks it for review. */
  forReview: boolean;
}

const EARTH_RADIUS_M = 6_371_008.8;
const radians = (d: number) => (d * Math.PI) / 180;

/** The great-circle distance in metres (haversine), as the office measures it. */
export function distanceMetres(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function measure(point: Position, places: readonly Place[]): Measured {
  let nearest: { place: Place; metres: number } | undefined;
  for (const place of places) {
    const metres = distanceMetres(point, place);
    if (nearest === undefined || metres < nearest.metres) nearest = { place, metres };
  }
  if (nearest === undefined) return { place: null, distanceM: null, forReview: true };
  const distanceM = Math.round(nearest.metres);
  return {
    place: nearest.place,
    distanceM,
    forReview: distanceM > nearest.place.radiusM || point.accuracyM > nearest.place.radiusM,
  };
}

export const extension = (contentType: string) =>
  contentType === 'image/png' ? 'png' : contentType === 'application/pdf' ? 'pdf' : 'jpg';

/** A receipt photo kept on the phone for a line; its local id stands for the file until upload. */
export function keepReceipt(
  engine: SyncEngine,
  args: { entityId: number; photo: TakenPhoto; at: string },
): Promise<string> {
  return engine.addPhoto({
    purpose: 'expense_receipt',
    entityId: args.entityId,
    uri: args.photo.uri,
    name: `receipt-${args.at.slice(0, 10)}.${extension(args.photo.contentType)}`,
    contentType: args.photo.contentType,
    size: args.photo.size,
    sha256: args.photo.sha256,
    takenAt: args.at,
  });
}

export interface DraftLine {
  id: string;
  /** Null until the person has chosen: no kind of spend is taken for granted. */
  category: ExpenseCategory | null;
  /** The day as typed, `23-12-2026`. */
  spentOn: string;
  /** Rupees as typed: `640`, `640.50` or `1,240`. */
  amount: string;
  description: string;
  /** The office's file id, or a local photo id until it is uploaded; null with no photo yet. */
  receiptFileId: string | null;
  /** The job it was spent on; null is office spending (overhead). */
  projectId: string | null;
}

export interface DraftClaim {
  /** The claim's id: made on the phone for a new claim. */
  id: string;
  entityId: number;
  /** Whether the office already has it (a draft pulled back), so a save changes it. */
  known: boolean;
  lines: DraftLine[];
}

/** A claim open on the phone; a person of several companies has yet to choose its company. */
export type OpenClaim = Omit<DraftClaim, 'entityId'> & { entityId: number | null };

/** The claim being filled, kept on the phone until it is saved or the person leaves it. */
export interface ClaimWork {
  claim: OpenClaim | null;
  /** The claim as it was opened or last saved. */
  saved: OpenClaim | null;
  /** The receipts that are photos on this phone, by local id. */
  localPhotos: string[];
  /** What the office refused, when the person opened the claim again from it. */
  refused?: RefusedClaim;
}

/** A refused change of a claim: what it was and why, and the spends as they were refused. */
export interface RefusedClaim {
  name: string;
  reason: string | null;
  lines: readonly DraftLine[];
}
export const NO_CLAIM: ClaimWork = { claim: null, saved: null, localPhotos: [] };

/** Whether leaving the claim would lose something the person did. */
export const claimUnsaved = (work: ClaimWork): boolean =>
  JSON.stringify(work.claim) !== JSON.stringify(work.saved);

/** Why a draft cannot be sent as it is; each has a sentence in the catalogue. */
export type DraftProblem = 'noLines' | 'receiptMissing' | 'amountInvalid' | 'detailsMissing';

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
/** Commas part the thousands, lakhs and crores; `640,50` is no amount, and never ₹64,050. */
const PARTED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d{1,2})?$/;

/** An amount as typed, in the contract's form (`640.5` → `640.50`), or undefined. */
export function moneyText(typed: string): string | undefined {
  const value = PARTED.test(typed.trim()) ? typed.trim().replace(/,/g, '') : typed.trim();
  if (!AMOUNT.test(value)) return undefined;
  const [rupees = '0', paise = ''] = value.split('.');
  const text = `${String(Number(rupees))}.${paise.padEnd(2, '0')}`;
  return /^0+\.00$/.test(text) ? undefined : text;
}

const DAY = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$|^(\d{2})(\d{2})(\d{4})$/;

/** A day as typed, `23-12-2026` or `23122026`, in the contract's form, or undefined for no day. */
export function dayTyped(typed: string): string | undefined {
  const [day, month, year] = (DAY.exec(typed.trim()) ?? []).slice(1).filter((part) => part);
  if (day === undefined || month === undefined || year === undefined) return undefined;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const at = new Date(`${iso}T00:00:00.000Z`);
  // The 31st of a month with 30 days would be read as the 1st of the next.
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== iso ? undefined : iso;
}

/** A day of the contract's form as a person types it: `2026-12-23` → `23-12-2026`. */
export const typedDay = (iso: string): string => iso.split('-').reverse().join('-');

/** An amount as people here read it: `124750.00` → `1,24,750.00`. */
export function rupees(amount: string): string {
  const [whole = '', paise = '00'] = amount.split('.');
  const lakhs = whole.slice(0, -3).replace(/\B(?=(?:\d\d)+$)/g, ',');
  return `${lakhs === '' ? '' : `${lakhs},`}${whole.slice(-3)}.${paise}`;
}

/** Sent, and neither paid back nor turned down yet. */
const OWED: ReadonlySet<string> = new Set(['submitted', 'manager_approved', 'approved']);

/** An amount in the contract's form (`640.50`) in paise. */
const paiseOf = (amount: string) => Number(amount.replace('.', ''));

/** Amounts in the contract's form added up, in paise so that no paisa is lost. */
export function sumOf(amounts: readonly string[]): string {
  const paise = amounts.reduce((sum, amount) => sum + paiseOf(amount), 0);
  return `${String(Math.floor(paise / 100))}.${String(paise % 100).padStart(2, '0')}`;
}

/**
 * What is to be paid back to the person, in rupees with paise: the sum of the claims the office has
 * and has neither paid back nor turned down, of those on the phone. A draft is not sent, so it is
 * no part of it.
 */
export const toBePaidBack = (claims: readonly { state: string; total: string }[]): string =>
  sumOf(claims.filter(({ state }) => OWED.has(state)).map(({ total }) => total));

/** What a spend can still lack, in the order of its boxes. */
export type LineGap = 'amount' | 'receipt' | 'category' | 'description' | 'day';

/**
 * What a spend still lacks before the office takes it; a receipt may follow until it is sent. With
 * `today` (`2026-12-23`), a day still to come is none: it is a slip, in the year or the month.
 */
export function lineGaps(line: DraftLine, today?: string): LineGap[] {
  const day = dayTyped(line.spentOn);
  const missing: Record<LineGap, boolean> = {
    amount: moneyText(line.amount) === undefined,
    receipt: line.receiptFileId === null,
    category: line.category === null,
    description: line.description.trim().length < 2,
    day: day === undefined || (today !== undefined && day > today),
  };
  return (Object.keys(missing) as LineGap[]).filter((gap) => missing[gap]);
}

/** A spend opened and left with nothing in it. */
export const untouched = (line: DraftLine): boolean =>
  line.amount.trim() === '' &&
  line.description.trim() === '' &&
  line.category === null &&
  line.receiptFileId === null &&
  line.projectId === null;

/** The first problem of a draft to save (`submit` false) or send for approval. */
export function draftProblem(
  { lines }: { lines: readonly DraftLine[] },
  submit: boolean,
  today?: string,
): DraftProblem | undefined {
  if (submit && lines.length === 0) return 'noLines';
  const gaps = lines.flatMap((line) => lineGaps(line, today));
  if (gaps.includes('amount')) return 'amountInvalid';
  if (gaps.some((gap) => gap !== 'receipt')) return 'detailsMissing';
  return submit && gaps.length > 0 ? 'receiptMissing' : undefined;
}

/** A claim's lines as its command carries them. */
export const claimLines = (lines: readonly DraftLine[]) =>
  lines.map((l) => ({
    id: l.id,
    category: l.category,
    spentOn: dayTyped(l.spentOn),
    amount: moneyText(l.amount),
    description: l.description.trim(),
    receiptFileId: l.receiptFileId,
    projectId: l.projectId,
  }));

/**
 * Saves the draft (`create` the first time, `update` after) and, to send it for approval, queues
 * `submit` behind it. The commands name the receipts kept on the phone, which they wait for.
 */
export async function saveClaim(
  engine: SyncEngine,
  draft: DraftClaim,
  options: {
    submit: boolean;
    localPhotos: ReadonlySet<string>;
    /** The spends the person began from, of a claim the office has (`NewCommand.from`). */
    from?: readonly DraftLine[];
  },
): Promise<void> {
  const problem = draftProblem(draft, options.submit);
  if (problem !== undefined) throw new Error(`the draft is not ready: ${problem}`);
  const lines = claimLines(draft.lines);
  const photos = lines.flatMap((l) =>
    l.receiptFileId !== null && options.localPhotos.has(l.receiptFileId) ? [l.receiptFileId] : [],
  );
  await engine.enqueue({
    recordId: draft.id,
    collection: 'expense_claims',
    name: draft.known ? 'finance.expense.claim.update' : 'finance.expense.claim.create',
    input: { id: draft.id, entityId: draft.entityId, lines },
    photos,
    ...(draft.known && options.from !== undefined
      ? { from: { lines: claimLines(options.from) } }
      : {}),
  });
  if (options.submit) await submitClaim(engine, draft);
}

/**
 * Queues the claim as it was last saved for approval, behind that save. It says which spends the
 * person saw as they sent it (`seen`): the office sends no other claim for them.
 */
export function submitClaim(
  engine: SyncEngine,
  { id, entityId, lines }: Pick<DraftClaim, 'id' | 'entityId' | 'lines'>,
): Promise<string> {
  return engine.enqueue({
    recordId: id,
    collection: 'expense_claims',
    name: 'finance.expense.claim.submit',
    input: { id, entityId, seen: { lines: claimLines(lines) } },
  });
}
