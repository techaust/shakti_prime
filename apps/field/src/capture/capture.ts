import type { SyncEngine } from '../sync/engine';

/**
 * F4's work on the phone (docs/03-roadmap-appendix/phase4.md §8.5, PRD FLD-01): a check-in with
 * its selfie, and an expense claim with a receipt photo on each line, each made offline as a
 * photo kept on the phone and a command in the outbox that names it; the outbox holds the command
 * until the photo is uploaded, then sends it with the office's file id. The screens call these;
 * the office decides, and a check-in outside the geofence is recorded for review, never refused.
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

const extension = (contentType: string) =>
  contentType === 'image/png' ? 'png' : contentType === 'application/pdf' ? 'pdf' : 'jpg';

/**
 * A check-in made now: the selfie kept on the phone with the place and time, and the command
 * queued with it. A site check-in names the visit's project and site. With location off there is
 * no place: the check-in goes without one and the office marks it for review.
 */
export async function recordCheckIn(
  engine: SyncEngine,
  args: {
    type: CheckInType;
    entityId: number;
    photo: TakenPhoto;
    position: Position | undefined;
    at: string;
    visit?: { projectId: string; siteId: string };
  },
): Promise<string> {
  const photoId = await engine.addPhoto({
    purpose: 'attendance_selfie',
    entityId: args.entityId,
    uri: args.photo.uri,
    name: `check-in-${args.at.slice(0, 10)}.${extension(args.photo.contentType)}`,
    contentType: args.photo.contentType,
    size: args.photo.size,
    sha256: args.photo.sha256,
    takenAt: args.at,
    ...(args.position === undefined ? {} : { lat: args.position.lat, lng: args.position.lng }),
  });
  const id = engine.newRecordId();
  await engine.enqueue({
    recordId: id,
    collection: 'attendance_sites',
    name: 'hr.attendance.check_in',
    input: {
      id,
      entityId: args.entityId,
      type: args.type,
      at: args.at,
      ...(args.position === undefined
        ? {}
        : {
            geo: {
              lat: args.position.lat,
              lng: args.position.lng,
              accuracyM: Math.min(10_000, Math.max(0, args.position.accuracyM)),
            },
          }),
      selfieFileId: photoId,
      ...(args.visit === undefined
        ? {}
        : { projectId: args.visit.projectId, siteId: args.visit.siteId }),
    },
    photos: [photoId],
  });
  return id;
}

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
  category: ExpenseCategory;
  spentOn: string;
  /** Rupees with paise, as typed: `640.50`. */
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
}
export const NO_CLAIM: ClaimWork = { claim: null, saved: null, localPhotos: [] };

/** Whether leaving the claim would lose something the person did. */
export const claimUnsaved = (work: ClaimWork): boolean =>
  JSON.stringify(work.claim) !== JSON.stringify(work.saved);

/** Why a draft cannot be sent as it is; each has a sentence in the catalogue. */
export type DraftProblem = 'noLines' | 'receiptMissing' | 'amountInvalid' | 'detailsMissing';

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;

/** An amount as typed, in the contract's form (`640.5` → `640.50`), or undefined. */
export function moneyText(typed: string): string | undefined {
  const value = typed.trim();
  if (!AMOUNT.test(value)) return undefined;
  const [rupees = '0', paise = ''] = value.split('.');
  const text = `${String(Number(rupees))}.${paise.padEnd(2, '0')}`;
  return /^0+\.00$/.test(text) ? undefined : text;
}

/** An amount as people here read it: `124750.00` → `1,24,750.00`. */
export function rupees(amount: string): string {
  const [whole = '', paise = '00'] = amount.split('.');
  const lakhs = whole.slice(0, -3).replace(/\B(?=(?:\d\d)+$)/g, ',');
  return `${lakhs === '' ? '' : `${lakhs},`}${whole.slice(-3)}.${paise}`;
}

/** The first problem of a draft to save (`submit` false) or send for approval. */
export function draftProblem(draft: DraftClaim, submit: boolean): DraftProblem | undefined {
  if (submit && draft.lines.length === 0) return 'noLines';
  for (const line of draft.lines) {
    if (moneyText(line.amount) === undefined) return 'amountInvalid';
    if (line.description.trim().length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(line.spentOn)) {
      return 'detailsMissing';
    }
  }
  if (submit && draft.lines.some((l) => l.receiptFileId === null)) return 'receiptMissing';
  return undefined;
}

/** A claim's lines as its command carries them. */
export const claimLines = (lines: readonly DraftLine[]) =>
  lines.map((l) => ({
    id: l.id,
    category: l.category,
    spentOn: l.spentOn,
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
  options: { submit: boolean; localPhotos: ReadonlySet<string> },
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
  });
  if (options.submit) {
    await engine.enqueue({
      recordId: draft.id,
      collection: 'expense_claims',
      name: 'finance.expense.claim.submit',
      input: { id: draft.id, entityId: draft.entityId },
    });
  }
}
