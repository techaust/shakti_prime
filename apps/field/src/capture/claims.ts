import type { SyncExpenseClaimRecord } from '@shakti/contracts';
import type { SyncEngine } from '../sync/engine';
import { madeAt } from '../sync/uuid';
import {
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
import { changeDraft, keptDrafts } from './drafts';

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
  changeDraft<ClaimWork>(engine, formOf(claim.id), (now) =>
    now === undefined || now.claim === null
      ? now
      : { ...now, claim: { ...now.claim, known: true }, saved: { ...claim, known: true } },
  );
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
    if (claimUnsaved(work) && !empty) await save(engine, work);
    if (!left) return;
    changeDraft<ClaimWork>(engine, formOf(id), (now) =>
      empty || (now !== undefined && !claimUnsaved(now)) ? undefined : now,
    );
  });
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
