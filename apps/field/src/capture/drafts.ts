import type { Database } from '@nozbe/watermelondb';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { LAST_SYNC_KEY, OWNER_KEY, type SyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';

/**
 * What the person has typed and not saved yet, kept on the phone under the job it was typed for.
 * The router keeps one copy of each screen for every job, and a lock takes every screen away, so
 * a screen's own state either shows one job's work under the next or loses it. A draft is neither:
 * it is read by its key, stays through a lock and the app being closed, and leaves when its work
 * is saved.
 *
 * Each person's drafts are kept apart, as their commands are, so nobody on a shared phone reads
 * another's. A draft whose job has left the person's work is dropped when the app next opens:
 * its screen can no longer be opened.
 */
interface Kept {
  projectId: string;
  value: unknown;
}

interface Drafts {
  /** False until what an earlier run of the app kept has been read. */
  ready: () => boolean;
  read: (key: string) => unknown;
  /** Changes a draft from what it holds now; undefined takes it away. */
  change: (key: string, projectId: string, update: (now: unknown) => unknown) => void;
  subscribe: (listener: () => void) => () => void;
}

const storageKey = (owner: string) => `drafts.${owner}`;

/** The jobs on the phone, or undefined while the store does not hold this person's yet. */
function jobsOf(database: Database, owner: string): Promise<ReadonlySet<string> | undefined> {
  return database.read(async () => {
    const holder = await database.localStorage.get<string>(OWNER_KEY);
    const synced = await database.localStorage.get<number>(LAST_SYNC_KEY);
    if (holder !== owner || synced === undefined) return undefined;
    return new Set(await database.get(SYNC_TABLES.projects).query().fetchIds());
  });
}

function openDrafts(database: Database, owner: string): Drafts {
  const drafts = new Map<string, Kept>();
  const listeners = new Set<() => void>();
  let ready = false;
  let writing = false;
  let changed = false;

  const tell = () => {
    for (const listener of listeners) listener();
  };

  /** One write at a time, and a last one for what changed meanwhile (a signature being drawn). */
  const keep = async () => {
    changed = true;
    if (writing) return;
    writing = true;
    try {
      while (changed) {
        changed = false;
        await database.localStorage.set(storageKey(owner), Object.fromEntries(drafts));
      }
    } catch {
      // The phone's store refused (it is full): the draft stays for as long as the app is open.
    } finally {
      writing = false;
    }
  };

  const load = async () => {
    try {
      const kept = await database.localStorage.get<Record<string, Kept>>(storageKey(owner));
      if (kept !== undefined) {
        const jobs = await jobsOf(database, owner);
        for (const [key, draft] of Object.entries(kept)) {
          if (jobs === undefined || jobs.has(draft.projectId)) drafts.set(key, draft);
        }
        if (drafts.size < Object.keys(kept).length) void keep();
      }
    } catch {
      // Nothing that can be read was kept: the person starts from empty boxes.
    }
    ready = true;
    tell();
  };
  void load();

  return {
    ready: () => ready,
    read: (key) => drafts.get(key)?.value,
    change(key, projectId, update) {
      const value = update(drafts.get(key)?.value);
      if (value === undefined) drafts.delete(key);
      else drafts.set(key, { projectId, value });
      tell();
      void keep();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** By store and person: a lock makes a new engine over the same store, and finds the same drafts. */
const open = new WeakMap<Database, Map<string, Drafts>>();

function draftsOf({ database, owner }: Pick<SyncEngine, 'database' | 'owner'>): Drafts {
  const people = open.get(database) ?? new Map<string, Drafts>();
  open.set(database, people);
  const drafts = people.get(owner) ?? openDrafts(database, owner);
  people.set(owner, drafts);
  return drafts;
}

/** Forgets the drafts in memory, as closing the app does (tests open the app again). */
export function closeDrafts(database: Database): void {
  open.delete(database);
}

export interface Draft<T> {
  value: T;
  /** False until the phone has read what it kept; nothing may be typed before. */
  ready: boolean;
  /** Changes this job's draft (undefined: nothing is left of it), also from work that ends after the screen shows another job. */
  change: (update: (now: T) => T | undefined) => void;
  clear: () => void;
}

/** The draft of `kind` for a job; `empty` (a constant) is a draft with nothing typed. */
export function useDraft<T extends object>(
  engine: SyncEngine,
  kind: string,
  projectId: string,
  empty: T,
): Draft<T> {
  const drafts = useMemo(() => draftsOf(engine), [engine]);
  const key = `${kind}:${projectId}`;
  const ready = useSyncExternalStore(drafts.subscribe, drafts.ready);
  const kept = useSyncExternalStore(drafts.subscribe, () => drafts.read(key)) as T | undefined;
  const change = useCallback(
    (update: (now: T) => T | undefined) => {
      drafts.change(key, projectId, (now) => update((now as T | undefined) ?? empty));
    },
    [drafts, key, projectId, empty],
  );
  const clear = useCallback(() => {
    drafts.change(key, projectId, () => undefined);
  }, [drafts, key, projectId]);
  return { value: kept ?? empty, ready, change, clear };
}
