import type { SyncExpenseClaimRecord } from '@shakti/contracts';
import { dayKey } from '../dates';
import type { SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { madeAt } from '../sync/uuid';
import {
  claimLines,
  claimUnsaved,
  draftProblem,
  moneyText,
  saveClaim,
  submitClaim,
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

/** A claim's command that the office does not have, or whose record the phone does not yet. */
export interface WaitingClaim {
  name: string;
  input: Record<string, unknown>;
  photos: readonly string[];
  /** It waits in Changes to check for a choice between it and the office's. */
  asks: boolean;
}

/**
 * Where a claim stands: only on this phone, as something in it is not complete; waiting for a choice
 * between this phone's and the office's; waiting here to go for approval; or as the office has it, a
 * draft that waits to reach it among them.
 */
export type ClaimStanding = 'onPhone' | 'toChoose' | 'toSend' | SyncExpenseClaimRecord['state'];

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
  /** It was sent from elsewhere without what is typed of it here: the person sees the two. */
  crossed: boolean;
}

export interface ClaimSources {
  office: readonly OfficeClaim[];
  /** The person's claim commands whose record the phone does not have yet, oldest first. */
  waiting: readonly WaitingClaim[];
  /** What is typed of them now. */
  drafts: readonly ClaimWork[];
  /** What was typed as `office` and `waiting` were read: one on its way from there to here. */
  before?: readonly ClaimWork[];
}

const CREATE = 'finance.expense.claim.create';
const SAVES: ReadonlySet<string> = new Set([CREATE, 'finance.expense.claim.update']);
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

/** What is typed of a claim and not handed over; a draft that says no more than that is none. */
const typedOf = (id: string, drafts: readonly ClaimWork[]): ClaimWork | undefined =>
  drafts.find((d) => d.claim?.id === id && claimUnsaved(d));

/**
 * A claim to go on with: what is typed of it, or as it was last handed over. A draft with nothing
 * unsaved in it gives way to the outbox's and the office's claim, which may have changed since, but
 * not to a reading of them from before it was handed over: a spend being typed would leave the page.
 */
export function claimWork(id: string, sources: ClaimSources): ClaimWork | undefined {
  const { drafts, before } = sources;
  const draft = drafts.find((d) => d.claim?.id === id);
  const then = before?.find((d) => d.claim?.id === id);
  const later =
    before !== undefined &&
    draft !== undefined &&
    draft.saved !== null &&
    JSON.stringify(draft.saved) !== JSON.stringify(then?.saved ?? null);
  return (
    typedOf(id, drafts) ??
    (later ? draft : undefined) ??
    handedOver(id, sources) ??
    draft ??
    (then !== undefined && (then.claim?.lines.length ?? 0) > 0 ? then : undefined)
  );
}

/** The total of the spends that have an amount. */
export const totalOf = (lines: readonly Pick<DraftLine, 'amount'>[]): string =>
  sumOf(lines.flatMap((l) => moneyText(l.amount) ?? []));

/** Every claim of the person's, the last begun first. */
export function claimRows(sources: ClaimSources): ClaimRow[] {
  const { office, waiting, drafts, before = [] } = sources;
  const ids = new Set([
    ...[...drafts, ...before].flatMap((d) => (d.claim === null ? [] : [d.claim.id])),
    ...waiting.map((w) => String(w.input.id)),
    ...office.map((c) => c.id),
  ]);
  return [...ids]
    .flatMap((id): ClaimRow[] => {
      const work = claimWork(id, sources);
      const claim = work?.claim;
      const record = office.find((c) => c.id === id);
      if (work === undefined || claim === undefined || claim === null) return [];
      const sending = waiting.some((w) => w.input.id === id && w.name === SUBMIT);
      // Sent already, the office's claim is the one that counts, whatever is typed of it here.
      // Of two versions the phone shows the person's, until they choose.
      const asked = asksFirst(id, waiting);
      const over = record !== undefined && record.state !== 'draft' && !sending && !asked;
      const { lines } = over ? record : claim;
      return [
        {
          id,
          entityId: claim.entityId,
          at: record === undefined ? madeAt(id) : Date.parse(record.createdAt),
          spends: lines.length,
          total: totalOf(lines),
          standing: asked
            ? 'toChoose'
            : sending
              ? 'toSend'
              : over
                ? record.state
                : claimUnsaved(work)
                  ? 'onPhone'
                  : (record?.state ?? 'draft'),
          reason: record?.rejectionReason ?? null,
          crossed: over && typedOf(id, drafts) !== undefined,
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
  changeDraft<ClaimWork>(engine, formOf(base.claim.id), (now) =>
    // A draft that says no more than what was handed over may be older than what `base` is.
    update(now !== undefined && claimUnsaved(now) ? now : base),
  );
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

export const isClaimCommand = (name: string) => SAVES.has(name) || name === SUBMIT;

/**
 * The person's claim commands whose record the phone does not have yet, those that wait for their
 * choice among them, in the order they were made.
 */
export async function waitingClaims(engine: SyncEngine): Promise<WaitingClaim[]> {
  const asked = (await engine.toCheck()).filter(
    (c) => c.status === 'conflict' && c.reason === 'field_newer_on_server',
  );
  return [...asked, ...(await engine.unseenCommands())]
    .filter((c) => isClaimCommand(c.name))
    .sort((a, b) => a.seq - b.seq)
    .map(({ name, input, photos, status }) => ({
      name,
      input,
      photos,
      asks: status === 'conflict',
    }));
}

const asksFirst = (id: string, waiting: readonly WaitingClaim[]) =>
  waiting.some((w) => w.input.id === id && w.asks);

/** What the phone has of the person's claims besides what is typed: as `useCaptureRecords` reads. */
async function readHandedOver(
  engine: SyncEngine,
): Promise<Pick<ClaimSources, 'office' | 'waiting'>> {
  const waiting = await waitingClaims(engine);
  const records = await engine.database.get(SYNC_TABLES.expenseClaims).query().fetch();
  return {
    waiting,
    office: records.map((r) => ({
      ...(JSON.parse(String(r._getRaw('record'))) as SyncExpenseClaimRecord),
      id: r.id,
    })),
  };
}

/** Today by the office's clock. */
const todayAtOffice = async (engine: SyncEngine) => dayKey(await engine.officeTime(engine.now()));

/**
 * Changes a claim from work that ends in its own time, a photo being kept: from the claim as it is
 * by then, wherever it is, and from `begun` when nothing of it was kept yet.
 */
export function reviseClaim(
  engine: SyncEngine,
  begun: ClaimWork,
  update: (now: ClaimWork) => ClaimWork,
): Promise<void> {
  return inTurn(engine, async () => {
    if (begun.claim === null) return;
    const base = handedOver(begun.claim.id, { ...(await readHandedOver(engine)), drafts: [] });
    changeClaim(engine, base ?? begun, update);
  });
}

/**
 * Keeps the claim's command, and notes what it holds: what is typed meanwhile stays typed. A claim
 * the office has, or is about to, is changed and never made again: that is read from what the phone
 * has of it, since what a page or a draft knew of it may be older.
 */
async function save(engine: SyncEngine, work: ClaimWork): Promise<boolean> {
  const { claim, saved, localPhotos } = work;
  if (claim === null || claim.entityId === null) return false;
  const { entityId, id } = claim;
  if (draftProblem(claim, false, await todayAtOffice(engine)) !== undefined) return false;
  const { office, waiting } = await readHandedOver(engine);
  // One whose first sending was refused is not at the office, whatever the draft noted then.
  const refused = (await engine.toCheck()).some(
    (c) => c.status === 'rejected' && c.name === CREATE && c.input.id === id,
  );
  const known =
    office.some((c) => c.id === id) ||
    waiting.some((w) => w.input.id === id && w.name === CREATE) ||
    (!refused && (claim.known || waiting.some((w) => w.input.id === id && SAVES.has(w.name))));
  const last = handedOver(id, { office: [], waiting, drafts: [] });
  await saveClaim(
    engine,
    { ...claim, entityId, known },
    {
      submit: false,
      localPhotos: new Set(localPhotos),
      // It goes on from the last change on its way. Never seen as the office has it: whatever is
      // there is set beside what is typed.
      from: last?.claim?.lines ?? saved?.lines ?? [],
    },
  );
  changeDraft<ClaimWork>(engine, formOf(id), (now) =>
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
    const { office, waiting } = await readHandedOver(engine);
    // Two versions wait for a choice: what is typed stays here until it is made.
    if (asksFirst(id, waiting)) return;
    // Sent from elsewhere meanwhile: nothing of it changes any more, and what is typed stays here.
    if (office.some((c) => c.id === id && c.state !== 'draft') && claimUnsaved(work)) return;
    const empty = !work.claim.known && work.claim.lines.length === 0;
    if (claimUnsaved(work) && !empty) await save(engine, work);
    if (!left) return;
    changeDraft<ClaimWork>(engine, formOf(id), (now) =>
      empty || (now !== undefined && !claimUnsaved(now)) ? undefined : now,
    );
  });
}

/**
 * Sends a complete claim for approval, and takes away what was typed of it. Once: a second press in
 * the same instant finds it on its way. Answers whether it goes: a claim of two versions waits for
 * the person's choice first.
 */
export function sendClaim(engine: SyncEngine, work: ClaimWork): Promise<boolean> {
  return inTurn(engine, async () => {
    const id = work.claim?.id;
    if (id === undefined) return false;
    const { waiting } = await readHandedOver(engine);
    if (asksFirst(id, waiting)) return false;
    if (waiting.some((w) => w.input.id === id && w.name === SUBMIT)) return true;
    // One handed over since is known to the office by now.
    const now = (await readWork(engine, id)) ?? work;
    const { claim } = now;
    if (claim === null || claim.entityId === null) return false;
    const problem = draftProblem(claim, true, await todayAtOffice(engine));
    if (problem !== undefined) throw new Error(`the claim is not ready: ${problem}`);
    // Two commands: were the phone full between them, the draft knows that the first is kept.
    await save(engine, now);
    await submitClaim(engine, { id, entityId: claim.entityId, lines: claim.lines });
    changeDraft<ClaimWork>(engine, formOf(id), () => undefined);
    return true;
  });
}

/**
 * The person chose the office's version of a claim: spends typed since are added to that one. Where
 * a spend of the version given up was changed, the draft stays as it is, and is set beside the
 * office's again when it is handed over.
 */
export async function buildOnTheirs(
  engine: SyncEngine,
  id: string,
  office: Record<string, unknown> | null,
): Promise<void> {
  const lines = office?.lines;
  if (!Array.isArray(lines)) return;
  const theirs = typedLines(lines as DraftLine[]);
  // Changes to check may be the first page of an app just opened: the drafts are read by then.
  await keptDrafts(engine);
  changeDraft<ClaimWork>(engine, formOf(id), (now) => {
    if (now === undefined || now.claim === null || now.saved === null) return now;
    if (!claimUnsaved(now)) return undefined;
    const typed = new Map(now.claim.lines.map((l) => [l.id, JSON.stringify(claimLines([l]))]));
    const { saved, claim } = now;
    if (saved.lines.some((l) => typed.get(l.id) !== JSON.stringify(claimLines([l])))) return now;
    const had = new Set([...saved.lines, ...theirs].map((l) => l.id));
    return {
      ...now,
      claim: { ...claim, lines: [...theirs, ...claim.lines.filter((l) => !had.has(l.id))] },
      saved: { ...claim, lines: theirs },
    };
  });
}

/** Takes a refused change of a claim off the list; after a first sending the office has no claim. */
export async function takeOffClaim(engine: SyncEngine, item: OutboxModel): Promise<void> {
  await engine.resolve(item.id, 'theirs');
  if (item.name !== CREATE) return;
  await keptDrafts(engine);
  changeDraft<ClaimWork>(engine, formOf(item.recordId), (now) =>
    now === undefined || now.claim === null
      ? now
      : { ...now, claim: { ...now.claim, known: false }, saved: null },
  );
}

/** Takes away the drafts that say no more than what was handed over, but the one that is open. */
export async function dropSpentDrafts(engine: SyncEngine, open: string | undefined): Promise<void> {
  const sources = await readHandedOver(engine);
  for (const { value } of (await keptDrafts(engine)).filter((d) => d.kind.startsWith('claim:'))) {
    const { claim } = value as ClaimWork;
    if (claim === null || claim.id === open || claimUnsaved(value as ClaimWork)) continue;
    if (handedOver(claim.id, { ...sources, drafts: [] }) === undefined) continue;
    changeDraft<ClaimWork>(engine, formOf(claim.id), (now) =>
      now !== undefined && claimUnsaved(now) ? now : undefined,
    );
  }
}

/** The spends typed here that the office's claim does not have, by what they say. */
export function onlyTyped(work: ClaimWork, office: Pick<OfficeClaim, 'lines'>): DraftLine[] {
  const at = new Set(office.lines.map((l) => l.id));
  return (work.claim?.lines ?? []).filter((l) => !at.has(l.id) && !untouched(l));
}

/** Gives up what is typed of a claim, with its receipts that nothing else names. */
export async function giveUpTyped(engine: SyncEngine, work: ClaimWork): Promise<void> {
  if (work.claim === null) return;
  changeDraft<ClaimWork>(engine, formOf(work.claim.id), () => undefined);
  for (const photoId of work.localPhotos) await dropReceipt(engine, photoId);
}

/**
 * Takes a receipt's photo off the phone, unless a change already handed over names it: the office
 * is on its way to have that one.
 */
export async function dropReceipt(engine: SyncEngine, photoId: string): Promise<void> {
  const named = [...(await engine.unseenCommands()), ...(await waitingClaims(engine))].some((c) =>
    c.photos.includes(photoId),
  );
  if (!named) await engine.removePhoto(photoId);
}
