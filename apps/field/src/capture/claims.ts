import { Q } from '@nozbe/watermelondb';
import type { SyncExpenseClaimRecord } from '@shakti/contracts';
import { PHOTO_MISSING } from '../auth/api';
import { dayKey } from '../dates';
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
  submitClaim,
  sumOf,
  typedDay,
  untouched,
  type ClaimWork,
  type DraftLine,
  type OpenClaim,
  type RefusedClaim,
} from './capture';
import { claimKind } from './draft-kinds';
import { changeDraft, draftsWritten, idsStillNamed, keptDrafts } from './drafts';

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
  /** Whether the office has taken it, and only its record is not here yet. */
  sent: boolean;
  /** It waits in Changes to check for a choice between it and the office's. */
  asks: boolean;
}

/**
 * Where a claim stands: only on this phone, as something in it is not complete; waiting for a choice
 * between this phone's and the office's; refused by the office and not put right; waiting here to go
 * for approval; or as the office has it, a draft that waits to reach it among them.
 */
export type ClaimStanding =
  'onPhone' | 'toChoose' | 'refused' | 'toSend' | SyncExpenseClaimRecord['state'];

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
  /** What the office refused of it. */
  refused: Pick<RefusedClaim, 'name' | 'reason'> | null;
  /** It was sent from elsewhere without what is typed of it here: the person sees the two. */
  crossed: boolean;
}

type RefusedChange = Pick<
  OutboxModel,
  'name' | 'status' | 'reason' | 'input' | 'photos' | 'server'
>;

export interface ClaimSources {
  office: readonly OfficeClaim[];
  /** The person's claim commands whose record the phone does not have yet, oldest first. */
  waiting: readonly WaitingClaim[];
  /** Their changes the office refused, which wait in Changes to check, oldest first. */
  refused?: readonly RefusedChange[];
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

/** Whether a draft says more than what was handed over: what is typed, or what the office refused. */
const saysMore = (work: ClaimWork): boolean => claimUnsaved(work) || work.refused !== undefined;

/** What is typed of a claim and not handed over; a draft that says no more than that is none. */
const typedOf = (id: string, drafts: readonly ClaimWork[]): ClaimWork | undefined =>
  drafts.find((d) => d.claim?.id === id && saysMore(d));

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

/**
 * The refused change of a claim that can be put right, and the claim as the person last had it, with
 * what they have typed of it since.
 */
export function refusalOf<T extends RefusedChange>(
  id: string,
  { refused, ...sources }: Omit<ClaimSources, 'refused'> & { refused?: readonly T[] },
): { item: T; work: ClaimWork } | undefined {
  for (const item of refused ?? []) {
    const work = item.input.id === id ? refusedClaim(item, sources) : undefined;
    if (work !== undefined) return { item, work };
  }
  return undefined;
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
    ...(sources.refused ?? []).map((c) => String(c.input.id)),
    ...office.map((c) => c.id),
  ]);
  return [...ids]
    .flatMap((id): ClaimRow[] => {
      const back = refusalOf(id, sources);
      const work = back?.work ?? claimWork(id, sources);
      const claim = work?.claim;
      const record = office.find((c) => c.id === id);
      if (work === undefined || claim === undefined || claim === null) return [];
      const sending = waiting.some((w) => w.input.id === id && w.name === SUBMIT);
      // Sent already, the office's claim is the one that counts, whatever is typed of it here.
      // Of two versions the phone shows the person's, until they choose.
      const asked = asksFirst(id, waiting);
      // Refused, it waits to be put right, whatever was to follow it.
      const gone = record !== undefined && record.state !== 'draft';
      const refused = gone
        ? undefined
        : (back?.work.refused ?? (asRefused(work) ? work.refused : undefined));
      const over = gone && !sending && !asked;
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
            : refused !== undefined
              ? 'refused'
              : sending
                ? 'toSend'
                : over
                  ? record.state
                  : claimUnsaved(work)
                    ? 'onPhone'
                    : (record?.state ?? 'draft'),
          refused: refused ?? null,
          reason: record?.rejectionReason ?? null,
          crossed: over && drafts.some((d) => d.claim?.id === id && claimUnsaved(d)),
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
    update(now !== undefined && saysMore(now) ? now : base),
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
      sent: status === 'sent',
      asks: status === 'conflict',
    }));
}

/** The person's changes of claims that the office refused, oldest first. */
export async function refusedChanges(engine: SyncEngine): Promise<OutboxModel[]> {
  return (await engine.toCheck()).filter(
    (c) => isClaimCommand(c.name) && (c.status === 'rejected' || c.reason === 'record_removed'),
  );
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
 * has of it, since what a page or a draft knew of it may be older. One refused is opened again
 * before (`openAgain`), and then knows that the office does not have it.
 */
async function save(engine: SyncEngine, work: ClaimWork): Promise<boolean> {
  const { claim, saved, localPhotos } = work;
  if (claim === null || claim.entityId === null) return false;
  const { entityId, id } = claim;
  if (draftProblem(claim, false, await todayAtOffice(engine)) !== undefined) return false;
  const { office, waiting } = await readHandedOver(engine);
  const known =
    claim.known ||
    office.some((c) => c.id === id) ||
    waiting.some((w) => w.input.id === id && SAVES.has(w.name));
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
  changeDraft<ClaimWork>(engine, formOf(id), (now) => {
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
    // Refused meanwhile: what is typed takes the place of the refused change, and is one with it.
    if ((await readWork(engine, id)) !== undefined) await openAgain(engine, id);
    const work = await readWork(engine, id);
    if (work === undefined || work.claim === null) return;
    const { office, waiting } = await readHandedOver(engine);
    // Two versions wait for a choice: what is typed stays here until it is made.
    if (asksFirst(id, waiting)) return;
    // Sent from elsewhere meanwhile: nothing of it changes any more, and what is typed stays here.
    if (office.some((c) => c.id === id && c.state !== 'draft') && claimUnsaved(work)) return;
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

/** Reasons that no office claim has the spends of a change to it. */
const NOT_AT_OFFICE: ReadonlySet<string> = new Set(['expense_claim_missing', 'record_removed']);

/**
 * The claim of a refused change as the person last had it: what is typed of it on the phone, with
 * the spends of the last change kept there, else those the office has (its draft, refused as it was
 * sent). None for a claim that is already sent, which nothing changes any more, nor where no spend
 * of it is left.
 */
export function refusedClaim(
  item: RefusedChange,
  { office, waiting, drafts }: Pick<ClaimSources, 'office' | 'waiting' | 'drafts'>,
): ClaimWork | undefined {
  if (!isClaimCommand(item.name)) return undefined;
  const id = String(item.input.id);
  const record = office.find((c) => c.id === id);
  if (record !== undefined && record.state !== 'draft') return undefined;
  if (item.reason === 'expense_claim_not_draft') return undefined;
  if (item.status === 'conflict' && item.reason !== 'record_removed') return undefined;
  // The last change the office took, whose record may not be here yet: it came before the refused one.
  const taken = waiting.filter((w) => w.sent && w.input.id === id && SAVES.has(w.name)).at(-1);
  const last =
    [item, ...waiting.filter((w) => !w.sent && w.input.id === id)]
      .filter((change) => SAVES.has(change.name))
      .at(-1) ?? taken;
  // What the person began their change from, so that one the website made since is still seen: that
  // of the change itself, else the last one the office took.
  const began = SAVES.has(item.name) ? item.server?.lines : (taken?.input.lines ?? record?.lines);
  const saved: OpenClaim | null =
    record === undefined && taken === undefined
      ? null
      : {
          id,
          entityId: Number(item.input.entityId),
          known: true,
          lines: typedLines((began ?? record?.lines ?? []) as DraftLine[]),
        };
  if (last === undefined && saved === null) return undefined;
  const lines =
    last === undefined ? (saved?.lines ?? []) : typedLines(last.input.lines as DraftLine[]);
  const known =
    saved !== null ||
    (item.name !== 'finance.expense.claim.create' && !NOT_AT_OFFICE.has(item.reason ?? ''));
  return withTyped(
    {
      claim: { id, entityId: Number(item.input.entityId), known, lines },
      saved,
      localPhotos: [...(last?.photos ?? [])],
      refused: {
        name: item.name,
        reason: item.reason,
        // Put right since and kept behind it, the claim is another than the one refused.
        lines: SAVES.has(item.name) ? typedLines(item.input.lines as DraftLine[]) : lines,
      },
    },
    drafts.find((d) => d.claim?.id === id),
  );
}

/**
 * A refused claim under what is typed of it: a refused spend the draft lacks comes back, unless the
 * person took it out themselves, as the draft tells by what it began from.
 */
function withTyped(work: ClaimWork, now: ClaimWork | undefined): ClaimWork {
  if (work.claim === null || now === undefined || now.claim === null) return work;
  const seen = [now.claim.lines, now.saved?.lines ?? [], now.refused?.lines ?? []];
  const known = new Set(seen.flat().map((l) => l.id));
  const back = work.claim.lines.filter((l) => !known.has(l.id));
  return {
    ...work,
    claim: { ...now.claim, known: work.claim.known, lines: [...now.claim.lines, ...back] },
    localPhotos: [...new Set([...now.localPhotos, ...work.localPhotos])],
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

/** What was refused of a claim, read from the phone as it is now, without what is typed of it. */
async function readRefusal(engine: SyncEngine, id: string) {
  const sources = await readHandedOver(engine);
  return refusalOf(id, { ...sources, drafts: [], refused: await refusedChanges(engine) });
}

/**
 * *Open the claim again*: a refused claim becomes the claim being filled, with its spends, amounts
 * and receipts and what was refused, and its changes leave the outbox. They leave only once the
 * phone has written the claim down, so an app closed between the two loses neither. It is read
 * anew: what the page read may be older than the claim. Answers whether the phone has the claim.
 */
export function openRefusedClaim(engine: SyncEngine, id: string): Promise<boolean> {
  return inTurn(engine, () => openAgain(engine, id));
}

async function openAgain(engine: SyncEngine, id: string): Promise<boolean> {
  const work = (await readRefusal(engine, id))?.work;
  // Opened a moment ago by another press or page, it is what it became.
  if (work === undefined || work.claim === null) {
    return (
      (await readWork(engine, id)) !== undefined ||
      handedOver(id, { ...(await readHandedOver(engine)), drafts: [] }) !== undefined
    );
  }
  const typed = await readWork(engine, id);
  const gone = await goneFrom(engine, [...work.localPhotos, ...(typed?.localPhotos ?? [])]);
  // Under what is typed of it as it is by now: the person may be going on in it.
  changeDraft<ClaimWork>(engine, formOf(id), (now) => {
    const again = withTyped(work, now);
    return {
      ...again,
      claim: again.claim && {
        ...again.claim,
        lines: again.claim.lines.map((l) =>
          l.receiptFileId !== null && gone.has(l.receiptFileId) ? { ...l, receiptFileId: null } : l,
        ),
      },
      localPhotos: again.localPhotos.filter((photoId) => !gone.has(photoId)),
    };
  });
  if (!(await draftsWritten(engine))) throw new Error('the claim was not kept');
  await engine.takeBack(id);
  return true;
}

/** Takes off the phone the receipts of a change given up that nothing else names. */
async function dropUnnamed(engine: SyncEngine, photos: readonly string[]): Promise<void> {
  // The drafts are looked through as the phone has written them, too.
  await draftsWritten(engine);
  const named = await idsStillNamed(engine.database);
  for (const photoId of photos) {
    if (!named.has(photoId)) await engine.removePhoto(photoId);
  }
}

/**
 * Gives a refused claim up, once the person has said so: what is typed of it goes, the refused
 * change with those that wait behind it, its sending for approval among them, and the receipts
 * nothing else names. What the office has of it stays as it is.
 */
export function giveUpRefused(engine: SyncEngine, id: string): Promise<void> {
  return inTurn(engine, async () => {
    const typed = await readWork(engine, id);
    // The changes first: closed between the two, the phone still has the claim as it was typed.
    const photos = await engine.takeBack(id);
    changeDraft<ClaimWork>(engine, formOf(id), () => undefined);
    await dropUnnamed(engine, [...photos, ...(typed?.localPhotos ?? [])]);
  });
}

/**
 * Takes off the list a refused change of a claim that is already sent for approval, which nothing
 * changes any more, with what waits behind it: that would only be refused after it. What is typed
 * of the claim stays, and is set beside the office's.
 */
export function takeOffRefused(engine: SyncEngine, id: string): Promise<void> {
  return inTurn(engine, async () => {
    await dropUnnamed(engine, await engine.takeBack(id));
  });
}

/** The person's choice between their version of a claim and the office's, and what follows it. */
export async function chooseVersion(
  engine: SyncEngine,
  item: OutboxModel,
  side: 'mine' | 'theirs',
): Promise<void> {
  if (side === 'mine') await engine.resolve(item.id, { mine: ['lines'] });
  else await keepTheirs(engine, item);
  // What was typed while it waited goes on from the one chosen, now that nothing holds it.
  await handOverClaim(engine, item.recordId, { left: true }).catch(() => undefined);
}

async function keepTheirs(engine: SyncEngine, item: OutboxModel): Promise<void> {
  const { photos, recordId, server } = item;
  await engine.resolve(item.id, 'theirs');
  await buildOnTheirs(engine, recordId, server);
  await dropUnnamed(engine, photos);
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
    await openAgain(engine, id);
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
async function buildOnTheirs(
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
    const typedSince = claim.lines.filter((l) => !had.has(l.id));
    const receipts = new Set(typedSince.map((l) => l.receiptFileId));
    return {
      ...now,
      claim: { ...claim, lines: [...theirs, ...typedSince] },
      saved: { ...claim, lines: theirs },
      localPhotos: now.localPhotos.filter((photoId) => receipts.has(photoId)),
    };
  });
}

/** Takes away the drafts that say no more than what was handed over, but the one that is open. */
export async function dropSpentDrafts(engine: SyncEngine, open: string | undefined): Promise<void> {
  const sources = await readHandedOver(engine);
  for (const { value } of (await keptDrafts(engine)).filter((d) => d.kind.startsWith('claim:'))) {
    const { claim } = value as ClaimWork;
    if (claim === null || claim.id === open || saysMore(value as ClaimWork)) continue;
    if (handedOver(claim.id, { ...sources, drafts: [] }) === undefined) continue;
    changeDraft<ClaimWork>(engine, formOf(claim.id), (now) =>
      now !== undefined && saysMore(now) ? now : undefined,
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
