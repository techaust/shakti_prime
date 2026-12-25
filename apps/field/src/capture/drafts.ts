import { Q, type Database } from '@nozbe/watermelondb';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { LAST_SYNC_KEY, OWNER_KEY, SYNC_TABLES } from '../sync/schema';
import { carriedOver, handedOverBefore, leftUnsaved } from './draft-kinds';
import { writesUntilEmptied } from '../sync/store-emptied';
import {
  draftsKey,
  dropLeftDrafts,
  everyDraft,
  idsIn,
  idsInWork,
  noteDraftsOf,
} from './draft-people';

/**
 * What the person has typed and not saved yet, kept on the phone under the job it was typed for
 * (an expense claim is of no one job).
 * The router keeps one copy of each screen for every job, and a lock takes every screen away, so
 * a screen's own state either shows one job's work under the next or loses it. A draft is neither:
 * it is read by its key, stays through a lock and the app being closed, and leaves when its work
 * is saved.
 *
 * Each person's drafts are kept apart, so nobody on a shared phone reads another's. They stay after
 * a sign-out, for the person's next sign-in here within 30 days, and are then dropped with their
 * photos (`draft-people.ts`). Settings names them before a sign-out. A draft whose job has left
 * the person's work stays 30 days too, in case the job comes back.
 */
interface Kept {
  kind: string;
  projectId: string | null;
  value: unknown;
  /** When the phone first saw that the job had left the person's work, in milliseconds. */
  goneAt?: number;
}

/** How long a draft waits for a job that left the person's work. */
export const GONE_JOB_MS = 30 * 24 * 60 * 60_000;
/** How soon drafts the phone could not keep are tried again. */
export const KEEP_RETRY_MS = 3_000;

type Form = Pick<Kept, 'kind' | 'projectId'>;

interface Drafts {
  /** False until what an earlier run of the app kept has been read. */
  ready: () => boolean;
  read: (key: string) => unknown;
  /** The ids named by what is in memory now: photos, a signature. */
  ids: () => string[];
  /** The drafts in memory now; the same list until one changes. */
  list: () => readonly Kept[];
  /** Every draft kept, once what an earlier run of the app kept has been read. */
  all: () => Promise<readonly Kept[]>;
  /** Changes a draft from what it holds now; undefined takes it away. */
  change: (of: Form, update: (now: unknown) => unknown) => void;
  /** Whether what is typed is in memory only: the phone refused the last write. */
  unkept: () => boolean;
  /** Ends once what was changed until now is written; whether the phone kept it. */
  written: () => Promise<boolean>;
  /** Looks for drafts of jobs that left the person's work, or came back to it. */
  sweep: () => Promise<void>;
  /** Stops trying again, as closing the app does. */
  close: () => void;
  /** Takes every draft away and keeps none from here on. */
  forget: () => void;
  subscribe: (listener: () => void) => () => void;
}

const keyOf = ({ kind, projectId }: Form) => `${kind}:${projectId ?? ''}`;

/** The jobs on the phone, or undefined while the store does not hold this person's yet. */
function jobsOf(database: Database, owner: string): Promise<ReadonlySet<string> | undefined> {
  return database.read(async () => {
    const holder = await database.localStorage.get<string>(OWNER_KEY);
    const synced = await database.localStorage.get<number>(LAST_SYNC_KEY);
    if (holder !== owner || synced === undefined) return undefined;
    return new Set(await database.get(SYNC_TABLES.projects).query().fetchIds());
  });
}

/** The person's commands not sent yet, or whose record the phone has yet to see, oldest first. */
async function waitingOf(database: Database, owner: string) {
  const rows = await database
    .get<OutboxModel>(SYNC_TABLES.outbox)
    .query(
      Q.where('owner', owner),
      Q.where('status', Q.oneOf(['pending', 'sent'])),
      Q.sortBy('seq', Q.asc),
    )
    .fetch();
  return rows.map((r) => ({ name: r.name, input: r.input }));
}

function openDrafts(database: Database, owner: string, now: () => number): Drafts {
  const drafts = new Map<string, Kept>();
  let listed: readonly Kept[] | undefined;
  const listeners = new Set<() => void>();
  let ready = false;
  let writing = false;
  let last = Promise.resolve();
  let changed = false;
  let forgotten = false;
  /** Asked anew after a wait, which the compiler takes `forgotten` to outlast unchanged. */
  const isForgotten = () => forgotten;
  /** Whether the person is on the list of who has drafts here (`draft-people.ts`). */
  let noted = false;
  let unkept = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let leaving: { remove: () => void } | undefined;
  const store = writesUntilEmptied(database);

  const tell = () => {
    listed = undefined;
    for (const listener of listeners) listener();
  };

  const stopRetry = () => {
    clearTimeout(retry);
    leaving?.remove();
    retry = leaving = undefined;
  };
  const setUnkept = (value: boolean) => {
    if (unkept === value) return;
    unkept = value;
    tell();
  };

  /** One write at a time, and a last one for what changed meanwhile (a signature being drawn). */
  const keep = (): Promise<void> => {
    changed = true;
    if (!writing) last = write();
    return last;
  };
  const write = async () => {
    writing = true;
    stopRetry();
    try {
      while (changed && !forgotten) {
        changed = false;
        // Listed first: no draft is on the phone of a person nobody would look for.
        if (!noted) await store.write(() => noteDraftsOf(database, owner, now()));
        noted = true;
        // The phone was emptied meanwhile (`forgetAllDrafts`): nothing is kept of anyone.
        if (isForgotten()) break;
        await database.localStorage.set(draftsKey(owner), Object.fromEntries(drafts));
      }
      setUnkept(false);
    } catch {
      // Stopped by the phone being emptied: there is nothing to keep any more.
      if (isForgotten()) return;
      // The phone's store refused (it is full): the draft stays for as long as the app is open,
      // the screens say so, and it is tried again soon and as the person leaves the app.
      setUnkept(true);
      retry = setTimeout(() => void keep(), KEEP_RETRY_MS);
      leaving = AppState.addEventListener('change', (next) => {
        if (next !== 'active') void keep();
      });
    } finally {
      writing = false;
    }
  };

  const sweep = async () => {
    if (drafts.size === 0) return;
    const jobs = await jobsOf(database, owner);
    if (jobs === undefined) return;
    let swept = false;
    for (const [key, { goneAt, ...draft }] of drafts) {
      if (draft.projectId === null || jobs.has(draft.projectId)) {
        if (goneAt === undefined) continue;
        drafts.set(key, draft);
      } else if (goneAt === undefined) drafts.set(key, { ...draft, goneAt: now() });
      else if (now() - goneAt >= GONE_JOB_MS) drafts.delete(key);
      else continue;
      swept = true;
    }
    if (swept) void keep();
  };

  const load = async () => {
    try {
      const kept = await database.localStorage.get<Record<string, Kept>>(draftsKey(owner));
      if (kept !== undefined && !forgotten) {
        const waiting = await waitingOf(database, owner);
        for (const stored of Object.values(kept)) {
          const draft = carriedOver(stored);
          const value = draft === undefined ? undefined : leftUnsaved(draft, waiting);
          if (draft === undefined || value === undefined) continue;
          const key = keyOf(draft);
          // One kept under its own name since is the later one.
          if (draft !== stored && kept[key] !== undefined) continue;
          drafts.set(key, { ...draft, value });
        }
        if (JSON.stringify(Object.fromEntries(drafts)) !== JSON.stringify(kept)) void keep();
        await sweep();
      }
    } catch {
      // Nothing that can be read was kept: the person starts from empty boxes.
    }
    ready = true;
    tell();
  };
  const loaded = load();

  return {
    ready: () => ready,
    read: (key) => drafts.get(key)?.value,
    ids: () => idsIn([...drafts.values()]),
    list: () => (listed ??= [...drafts.values()]),
    async all() {
      await loaded;
      return [...drafts.values()];
    },
    change(of, update) {
      if (forgotten) return;
      const key = keyOf(of);
      const value = update(drafts.get(key)?.value);
      if (value === undefined) drafts.delete(key);
      else drafts.set(key, { ...of, value });
      tell();
      void keep();
    },
    unkept: () => unkept,
    async written() {
      await loaded;
      await last;
      return !unkept;
    },
    async sweep() {
      await loaded;
      await sweep();
    },
    close: stopRetry,
    forget() {
      forgotten = true;
      stopRetry();
      drafts.clear();
      tell();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** By store and person: a lock makes a new engine over the same store, and finds the same drafts. */
const open = new WeakMap<Database, Map<string, Drafts>>();

type Store = Pick<SyncEngine, 'database' | 'owner' | 'now'> & Partial<Pick<SyncEngine, 'gone'>>;

function draftsOf({ database, owner, now, gone }: Store): Drafts {
  // Work that ends after the phone was emptied finds nothing, and leaves nothing.
  if (gone?.() === true) {
    const none = openDrafts(database, owner, now);
    none.forget();
    return none;
  }
  const people = open.get(database) ?? new Map<string, Drafts>();
  open.set(database, people);
  const drafts = people.get(owner) ?? openDrafts(database, owner, now);
  people.set(owner, drafts);
  return drafts;
}

/** Drops what the app holds in memory of a person's drafts, and any write still on its way. */
function forgetInMemory(database: Database, owner: string): void {
  const people = open.get(database);
  people?.get(owner)?.forget();
  people?.delete(owner);
}

/** The drafts of everyone signed out for 30 days leave the phone (`draft-people.ts`). */
export function dropOldDrafts(left: Parameters<typeof dropLeftDrafts>[0]): Promise<void> {
  return dropLeftDrafts(left, (owner) => {
    forgetInMemory(left.database, owner);
  });
}

/** The phone is emptied: nobody's drafts stay in memory, and no write of one is still to come. */
export function forgetAllDrafts(database: Database): void {
  for (const owner of [...(open.get(database)?.keys() ?? [])]) forgetInMemory(database, owner);
}

/** Every photo and signature named by a command not sent yet or a draft, those in memory too. */
export async function idsStillNamed(database: Database): Promise<Set<string>> {
  const ids = await idsInWork(database);
  for (const drafts of open.get(database)?.values() ?? []) {
    for (const id of drafts.ids()) ids.add(id);
  }
  return ids;
}

/** The records of work handed over that a draft holds (`handedOverBefore`), those in memory too. */
export async function handedOverInDrafts(database: Database): Promise<Set<string>> {
  const inMemory = [...(open.get(database)?.values() ?? [])].flatMap((drafts) => drafts.list());
  const drafts = [...inMemory, ...(await everyDraft(database))];
  return new Set(drafts.flatMap((draft) => handedOverBefore(draft) ?? []));
}

/** What the person has typed and not saved, whatever screen is open. */
export function keptDrafts(engine: Store) {
  return draftsOf(engine).all();
}

/** Changes a draft from what it holds now, whatever screen is open; undefined takes it away. */
export function changeDraft<T>(
  engine: Store,
  of: Form,
  update: (now: T | undefined) => T | undefined,
): void {
  draftsOf(engine).change(of, (now) => update(now as T | undefined));
}

/** Whether the phone has written every change made to the person's drafts until now. */
export function draftsWritten(engine: Store): Promise<boolean> {
  return draftsOf(engine).written();
}

/**
 * Reads the person's drafts against the commands not sent yet: the engine calls it before its
 * first push, after which a draft can no longer be told from one whose command has gone.
 */
export async function settleDrafts(engine: Store): Promise<void> {
  await draftsOf(engine).all();
}

/** Looks at whose jobs the drafts are of, after a sync brought the person's jobs. */
export function sweepDrafts(engine: Store): Promise<void> {
  return draftsOf(engine).sweep();
}

/** Forgets the drafts in memory, as closing the app does (tests open the app again). */
export function closeDrafts(database: Database): void {
  for (const drafts of open.get(database)?.values() ?? []) drafts.close();
  open.delete(database);
}

export interface Draft<T> {
  value: T;
  /** False until the phone has read what it kept; nothing may be typed before. */
  ready: boolean;
  /** Whether the phone could not keep it: it is lost if the app is closed now. */
  unkept: boolean;
  /**
   * Changes this job's draft (undefined, or back to `empty`: nothing is left of it), also from
   * work that ends after the screen shows another job.
   */
  change: (update: (now: T) => T | undefined) => void;
  clear: () => void;
}

/** Every draft of a form, as the claims being filled; empty until the phone has read them. */
export function useDraftsOf(
  engine: Store,
  form: string,
): Pick<Draft<unknown>, 'ready' | 'unkept'> & { values: unknown[] } {
  const drafts = useMemo(() => draftsOf(engine), [engine]);
  const ready = useSyncExternalStore(drafts.subscribe, drafts.ready);
  const unkept = useSyncExternalStore(drafts.subscribe, drafts.unkept);
  const list = useSyncExternalStore(drafts.subscribe, drafts.list);
  const values = useMemo(
    () => list.filter((d) => d.kind.split(':')[0] === form).map((d) => d.value),
    [list, form],
  );
  return { ready, unkept, values };
}

/** The draft of `kind` for a job, or of no one job; `empty` (a constant) has nothing typed. */
export function useDraft<T extends object>(
  engine: SyncEngine,
  kind: string,
  projectId: string | null,
  empty: T,
): Draft<T> {
  const drafts = useMemo(() => draftsOf(engine), [engine]);
  const key = keyOf({ kind, projectId });
  const ready = useSyncExternalStore(drafts.subscribe, drafts.ready);
  const unkept = useSyncExternalStore(drafts.subscribe, drafts.unkept);
  const kept = useSyncExternalStore(drafts.subscribe, () => drafts.read(key)) as T | undefined;
  const change = useCallback(
    (update: (now: T) => T | undefined) => {
      drafts.change({ kind, projectId }, (now) => {
        const next = update((now as T | undefined) ?? empty);
        return JSON.stringify(next) === JSON.stringify(empty) ? undefined : next;
      });
    },
    [drafts, kind, projectId, empty],
  );
  const clear = useCallback(() => {
    drafts.change({ kind, projectId }, () => undefined);
  }, [drafts, kind, projectId]);
  return { value: kept ?? empty, ready, unkept, change, clear };
}
