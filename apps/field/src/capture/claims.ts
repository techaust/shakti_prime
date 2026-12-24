import { Q } from '@nozbe/watermelondb';
import type { SyncExpenseClaimRecord } from '@shakti/contracts';
import { PHOTO_MISSING } from '../auth/api';
import type { SyncEngine } from '../sync/engine';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { madeAt } from '../sync/uuid';
import {
  claimLines,
  claimUnsaved,
  draftProblem,
  moneyText,
  saveClaim,
  sumOf,
  typedDay,
  untouched,
  type ClaimWork,
  type DraftLine,
  type OpenClaim,
} from './capture';
import { claimKind } from './draft-kinds';
import { changeDraft, draftsWritten, idsStillNamed, keptDrafts } from './drafts';

/**
 * The person's claims as their phone knows them: what the office last sent, under what waits in the
 * outbox, under what is typed and not handed over. Several are open at once, each under its own id
 * (docs/03-roadmap-appendix/phase4.md §8.5).
 */

export type OfficeClaim = SyncExpenseClaimRecord & { id: string };

/** A claim's command that waits to be sent. */
export interface WaitingClaim {
  name: string;
  input: Record<string, unknown>;
  photos: readonly string[];
}

/**
 * Where a claim stands: only on this phone, as something in it is not complete; waiting here to go
 * for approval; or as the office has it, a draft that waits to reach it among them.
 */
export type ClaimStanding = 'onPhone' | 'toSend' | SyncExpenseClaimRecord['state'];

export interface ClaimRow {
  id: string;
  entityId: number | null;
  /** When it was begun, in milliseconds. */
  at: number;
  spends: number;
  total: string;
  standing: ClaimStanding;
  /** Why it was turned down, in the words of who did. */
  reason: string | null;
}

export interface ClaimSources {
  office: readonly OfficeClaim[];
  /** The person's claim commands not sent yet, oldest first. */
  waiting: readonly WaitingClaim[];
  drafts: readonly ClaimWork[];
}

const SAVES: ReadonlySet<string> = new Set([
  'finance.expense.claim.create',
  'finance.expense.claim.update',
]);
const SUBMIT = 'finance.expense.claim.submit';

/** A claim's lines as its command or the office's record holds them, as the boxes show them. */
const typedLines = (lines: readonly (DraftLine & { overLimit?: boolean })[]): DraftLine[] =>
  lines.map((l) => ({
    id: l.id,
    category: l.category,
    spentOn: typedDay(l.spentOn),
    amount: l.amount.replace(/\.00$/, ''),
    description: l.description,
    receiptFileId: l.receiptFileId,
    projectId: l.projectId,
  }));

/** A claim as it was last handed over: by the command that waits, or by the office. */
function handedOver(id: string, { office, waiting }: ClaimSources): ClaimWork | undefined {
  const saves = waiting.filter((w) => w.input.id === id && SAVES.has(w.name));
  const last = saves.at(-1);
  const record = office.find((c) => c.id === id);
  const claim: OpenClaim | undefined =
    last !== undefined
      ? {
          id,
          entityId: Number(last.input.entityId),
          known: true,
          lines: typedLines(last.input.lines as DraftLine[]),
        }
      : record !== undefined
        ? { id, entityId: record.entityId, known: true, lines: typedLines(record.lines) }
        : undefined;
  return claim === undefined
    ? undefined
    : { claim, saved: claim, localPhotos: [...(last?.photos ?? [])] };
}

/** A claim to go on with: what is typed of it, or as it was last handed over. */
export function claimWork(id: string, sources: ClaimSources): ClaimWork | undefined {
  return sources.drafts.find((d) => d.claim?.id === id) ?? handedOver(id, sources);
}

/** The total of the spends that have an amount. */
export const totalOf = (lines: readonly Pick<DraftLine, 'amount'>[]): string =>
  sumOf(lines.flatMap((l) => moneyText(l.amount) ?? []));

/** Every claim of the person's, the last begun first. */
export function claimRows(sources: ClaimSources): ClaimRow[] {
  const { office, waiting, drafts } = sources;
  const ids = new Set([
    ...drafts.flatMap((d) => (d.claim === null ? [] : [d.claim.id])),
    ...waiting.map((w) => String(w.input.id)),
    ...office.map((c) => c.id),
  ]);
  return [...ids]
    .flatMap((id): ClaimRow[] => {
      const work = claimWork(id, sources);
      const claim = work?.claim;
      const record = office.find((c) => c.id === id);
      if (work === undefined || claim === undefined || claim === null) return [];
      return [
        {
          id,
          entityId: claim.entityId,
          at: record === undefined ? madeAt(id) : Date.parse(record.createdAt),
          spends: claim.lines.length,
          total: totalOf(claim.lines),
          standing: waiting.some((w) => w.input.id === id && w.name === SUBMIT)
            ? 'toSend'
            : claimUnsaved(work)
              ? 'onPhone'
              : (record?.state ?? 'draft'),
          reason: record?.rejectionReason ?? null,
        },
      ];
    })
    .sort((a, b) => b.at - a.at);
}

const formOf = (id: string) => ({ kind: claimKind(id), projectId: null });

/** Changes a claim from what is typed of it, or from `base`, as it was last handed over. */
export function changeClaim(
  engine: SyncEngine,
  base: ClaimWork,
  update: (now: ClaimWork) => ClaimWork,
): void {
  if (base.claim === null) return;
  changeDraft<ClaimWork>(engine, formOf(base.claim.id), (now) => update(now ?? base));
}

/** The claims being handed over, one after another, by store: none is handed over twice. */
const going = new WeakMap<object, Promise<unknown>>();

function inTurn<T>(engine: SyncEngine, act: () => Promise<T>): Promise<T> {
  const before = going.get(engine.database) ?? Promise.resolve();
  const turn = before.then(act, act);
  going.set(engine.database, turn);
  return turn;
}

const readWork = async (engine: SyncEngine, id: string): Promise<ClaimWork | undefined> => {
  const { kind } = formOf(id);
  return (await keptDrafts(engine)).find((d) => d.kind === kind)?.value as ClaimWork | undefined;
};

/** Keeps the claim's command, and notes what it holds: what is typed meanwhile stays typed. */
async function save(engine: SyncEngine, work: ClaimWork): Promise<boolean> {
  const { claim, localPhotos } = work;
  if (claim === null || claim.entityId === null) return false;
  const { entityId } = claim;
  if (draftProblem(claim, false) !== undefined) return false;
  await saveClaim(
    engine,
    { ...claim, entityId },
    { submit: false, localPhotos: new Set(localPhotos) },
  );
  changeDraft<ClaimWork>(engine, formOf(claim.id), (now) => {
    if (now === undefined || now.claim === null) return now;
    const { claim: open, localPhotos } = now;
    // Put right and handed over: what was refused is past.
    return {
      claim: { ...open, known: true },
      saved: { ...claim, known: true },
      localPhotos,
    };
  });
  return true;
}

/**
 * Hands a claim over to be sent to the office as a draft, once each of its spends is complete; until
 * then it stays typed on this phone. When the person has left it (`left`), a spend with nothing in
 * it goes, and so does what is typed once a command holds it all.
 */
export function handOverClaim(
  engine: SyncEngine,
  id: string,
  { left }: { left: boolean },
): Promise<void> {
  return inTurn(engine, async () => {
    if (left) {
      changeDraft<ClaimWork>(engine, formOf(id), (now) =>
        now === undefined || now.claim === null
          ? now
          : {
              ...now,
              claim: { ...now.claim, lines: now.claim.lines.filter((l) => !untouched(l)) },
            },
      );
    }
    const work = await readWork(engine, id);
    if (work === undefined || work.claim === null) return;
    const empty = !work.claim.known && work.claim.lines.length === 0;
    // Sent again as it was refused it would come back: it stays on the phone until it is put right.
    if (claimUnsaved(work) && !empty && !asRefused(work)) await save(engine, work);
    if (!left) return;
    changeDraft<ClaimWork>(engine, formOf(id), (now) =>
      empty || (now !== undefined && !claimUnsaved(now)) ? undefined : now,
    );
  });
}

const sameSpends = (a: readonly DraftLine[], b: readonly DraftLine[]) =>
  JSON.stringify(claimLines(a)) === JSON.stringify(claimLines(b));

/** Whether a claim opened again still says what the office refused. */
const asRefused = ({ claim, refused }: ClaimWork): boolean =>
  claim !== null && refused !== undefined && sameSpends(claim.lines, refused.lines);

const isClaimChange = (name: string) => SAVES.has(name) || name === SUBMIT;

/** Reasons that no office claim has the spends of a change to it. */
const NOT_AT_OFFICE: ReadonlySet<string> = new Set(['expense_claim_missing', 'record_removed']);

/**
 * The claim of a refused change as the person last had it: the spends of the last change kept on
 * the phone, else those the office has (its draft, refused as it was sent). None for a claim that
 * is already sent, which nothing changes any more, nor where no spend of it is left.
 */
export function refusedClaim(
  item: Pick<OutboxModel, 'name' | 'status' | 'reason' | 'input' | 'photos'>,
  { office, waiting }: Pick<ClaimSources, 'office' | 'waiting'>,
): ClaimWork | undefined {
  if (!isClaimChange(item.name)) return undefined;
  const id = String(item.input.id);
  const record = office.find((c) => c.id === id);
  if (record !== undefined && record.state !== 'draft') return undefined;
  if (item.reason === 'expense_claim_not_draft') return undefined;
  if (item.status === 'conflict' && item.reason !== 'record_removed') return undefined;
  const last = [item, ...waiting.filter((w) => w.input.id === id)]
    .filter((change) => SAVES.has(change.name))
    .at(-1);
  const saved: OpenClaim | null =
    record === undefined
      ? null
      : { id, entityId: record.entityId, known: true, lines: typedLines(record.lines) };
  if (last === undefined && saved === null) return undefined;
  const lines =
    last === undefined ? (saved?.lines ?? []) : typedLines(last.input.lines as DraftLine[]);
  const known =
    record !== undefined ||
    (item.name !== 'finance.expense.claim.create' && !NOT_AT_OFFICE.has(item.reason ?? ''));
  return {
    claim: { id, entityId: Number(item.input.entityId), known, lines },
    saved,
    localPhotos: [...(last?.photos ?? [])],
    refused: { name: item.name, reason: item.reason, lines },
  };
}

/** The receipts the phone no longer has: their spends ask for a photo again. */
async function goneFrom(engine: SyncEngine, photoIds: readonly string[]): Promise<Set<string>> {
  const rows = await engine.database
    .get<PhotoModel>(SYNC_TABLES.photos)
    .query(Q.where('id', Q.oneOf([...photoIds])))
    .fetch();
  const here = new Set(rows.filter((p) => p.lastReason !== PHOTO_MISSING).map((p) => p.id));
  return new Set(photoIds.filter((id) => !here.has(id)));
}

/**
 * *Open the claim again*: a refused claim becomes the claim being filled, with its spends, amounts
 * and receipts and what was refused, and its changes leave the outbox. They leave only once the
 * phone has written the claim down, so an app closed between the two loses neither. A claim typed
 * further since keeps what was typed, with the refused spends it does not have. Answers its id.
 */
export function openRefusedClaim(
  engine: SyncEngine,
  item: OutboxModel,
  sources: Pick<ClaimSources, 'office' | 'waiting'>,
): Promise<string | undefined> {
  return inTurn(engine, async () => {
    const work = refusedClaim(item, sources);
    if (work === undefined || work.claim === null) return undefined;
    const { claim } = work;
    const gone = await goneFrom(engine, work.localPhotos);
    const present = (lines: readonly DraftLine[]) =>
      lines.map((l) =>
        l.receiptFileId !== null && gone.has(l.receiptFileId) ? { ...l, receiptFileId: null } : l,
      );
    const lines = present(claim.lines);
    const localPhotos = work.localPhotos.filter((id) => !gone.has(id));
    changeDraft<ClaimWork>(engine, formOf(claim.id), (now) => {
      if (now === undefined || now.claim === null) {
        return { ...work, claim: { ...claim, lines }, localPhotos };
      }
      const typed = new Set(now.claim.lines.map((l) => l.id));
      return {
        ...work,
        claim: {
          ...now.claim,
          known: claim.known,
          lines: [...now.claim.lines, ...lines.filter((l) => !typed.has(l.id))],
        },
        localPhotos: [...new Set([...now.localPhotos, ...localPhotos])],
      };
    });
    if (!(await draftsWritten(engine))) throw new Error('the claim was not kept');
    await engine.takeBack(claim.id);
    return claim.id;
  });
}

/**
 * Takes a refused change of a claim off the list for good: with one that never reached the office go
 * the changes made after it, and the receipts nothing names any more, unless the office has them.
 */
export async function giveUpClaimChange(engine: SyncEngine, item: OutboxModel): Promise<void> {
  if (item.name === 'finance.expense.claim.create') await engine.takeBack(item.recordId);
  else await engine.resolve(item.id, 'theirs');
  const named = await idsStillNamed(engine.database);
  for (const photoId of item.photos) {
    if (!named.has(photoId)) await engine.removePhoto(photoId);
  }
}

/** Sends a complete claim for approval, and takes away what was typed of it. */
export function sendClaim(engine: SyncEngine, work: ClaimWork): Promise<void> {
  return inTurn(engine, async () => {
    const id = work.claim?.id;
    if (id === undefined) return;
    // One handed over since is known to the office by now.
    const { claim, localPhotos } = (await readWork(engine, id)) ?? work;
    if (claim === null || claim.entityId === null) return;
    const { entityId } = claim;
    await saveClaim(
      engine,
      { ...claim, entityId },
      { submit: true, localPhotos: new Set(localPhotos) },
    );
    changeDraft<ClaimWork>(engine, formOf(id), () => undefined);
  });
}

/**
 * Takes a receipt's photo off the phone, unless a change already handed over names it: the office
 * is on its way to have that one.
 */
export async function dropReceipt(engine: SyncEngine, photoId: string): Promise<void> {
  const named = (await engine.waitingCommands()).some((c) => c.photos.includes(photoId));
  if (!named) await engine.removePhoto(photoId);
}
