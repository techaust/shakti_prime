import type { Database } from '@nozbe/watermelondb';
import type SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import type * as SqliteModule from '@nozbe/watermelondb/adapters/sqlite';
import type * as AppDatabase from '../sync/database';
import type * as AppMigrations from '../sync/migrations';
import type * as AppSchema from '../sync/schema';

/**
 * The phone's own store for the tests that need it as it is: WatermelonDB's SQLite adapter on a real
 * file, through Node's SQLite, since the driver its Node build asks for is not installed. LokiJS in
 * memory (`memory-database.ts`) hides two things of a phone: a `write()` is only a queue, so each
 * batch and each local value in it is a transaction of its own, and an app can be closed or the
 * phone found full between them; and a batch the store refused leaves the change on the row in
 * memory.
 */

type Args = readonly unknown[] | undefined;
const bound = (args: Args): unknown[] => (args ?? []).map((v) => v ?? null);

/** The parts of Node's own modules used here: the app's types know nothing of Node. */
interface NodeStatement {
  run: (...args: unknown[]) => unknown;
  get: (...args: unknown[]) => unknown;
  all: (...args: unknown[]) => unknown[];
}
interface NodeDatabase {
  exec: (query: string) => void;
  prepare: (query: string) => NodeStatement;
  close: () => void;
}
interface NodeFiles {
  mkdtempSync: (prefix: string) => string;
  rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
}

/** A folder of its own for the stores of a test file, gone with it. */
export function storeFolder(): string {
  const { mkdtempSync, rmSync } = jest.requireActual('node:fs') as NodeFiles;
  const { tmpdir } = jest.requireActual('node:os') as { tmpdir: () => string };
  const folder = mkdtempSync(`${tmpdir()}/shakti-field-`);
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  return folder;
}

/** The part of better-sqlite3 that the adapter's Node build uses. */
class MockDriver {
  readonly memory: boolean;
  open = true;
  private readonly db: NodeDatabase;
  constructor(path: string) {
    const { DatabaseSync } = jest.requireActual('node:sqlite') as {
      DatabaseSync: new (path: string) => NodeDatabase;
    };
    this.db = new DatabaseSync(path);
    this.memory = path === ':memory:';
    if (!this.memory) this.db.exec('pragma journal_mode = WAL; pragma synchronous = OFF;');
  }
  prepare(query: string) {
    const statement = this.db.prepare(query);
    return {
      run: (args: Args) => statement.run(...bound(args)),
      get: (args: Args) => statement.get(...bound(args)),
      all: (args: Args) => statement.all(...bound(args)),
    };
  }
  exec(query: string) {
    this.db.exec(query);
    return this;
  }
  transaction(work: () => void) {
    return () => {
      this.db.exec('begin exclusive transaction');
      try {
        work();
        this.db.exec('commit transaction');
      } catch (error) {
        this.db.exec('rollback transaction');
        throw error;
      }
    };
  }
  pragma(query: string, options?: { simple?: boolean }): unknown {
    if (query.includes('=')) {
      this.db.exec(`pragma ${query}`);
      return undefined;
    }
    const row = this.db.prepare(`pragma ${query}`).get() as Record<string, unknown>;
    return options?.simple === true ? Object.values(row)[0] : row;
  }
  close() {
    this.db.close();
    this.open = false;
  }
}
jest.mock('better-sqlite3', () => MockDriver, { virtual: true });
// The preset takes the phone's native half of the adapter; these tests run its Node half.
jest.mock(
  '@nozbe/watermelondb/adapters/sqlite/makeDispatcher',
  () =>
    jest.requireActual('@nozbe/watermelondb/adapters/sqlite/makeDispatcher/index.js'),
);

/**
 * What befalls one transaction of the store: refused as a full phone refuses it, or the app closed
 * just before it or just after, when nothing of that run goes on.
 */
export type StoreTrouble = 'full' | 'closedBefore' | 'closedAfter';

type Answer = (result: { value?: unknown; error?: Error }) => void;
interface Dispatcher {
  call: (method: string, args: unknown[], answer: Answer) => void;
}

export interface SqliteStore {
  database: Database;
  /** The transactions this run has made, each by its tables: `insert outbox`. */
  steps: string[];
  /** Whether the app still runs. */
  open: () => boolean;
  close: () => void;
}

/** A transaction in words: each table it writes to, and the key of a local value. */
function wordsOf(operations: readonly (readonly [number, string, string, readonly Args[]])[]) {
  const words = operations.map(([, table, sql, args]) => {
    const [verb = ''] = sql.trim().split(' ');
    const [, named = table] = /(?:into|from|update) "?(\w+)"?/i.exec(sql) ?? [];
    const key = named === 'local_storage' ? ` ${String(args[0]?.[0])}` : '';
    return `${verb.toLowerCase()} ${named}${key}`;
  });
  return [...new Set(words)].join(', ');
}

/**
 * A run of the app over the file at `path`: opened again, it finds what the runs before had
 * committed. `trouble` is asked at each transaction, by its words and its number in this run.
 */
export async function sqliteDatabase(
  path: string,
  trouble: (step: string, count: number) => StoreTrouble | undefined = () => undefined,
): Promise<SqliteStore> {
  const { default: Adapter } = jest.requireActual(
    '@nozbe/watermelondb/adapters/sqlite',
  ) as typeof SqliteModule;
  const { createDatabase } = jest.requireActual('../sync/database') as typeof AppDatabase;
  const { fieldSchema } = jest.requireActual('../sync/schema') as typeof AppSchema;
  const { fieldMigrations } = jest.requireActual('../sync/migrations') as typeof AppMigrations;
  let refused: Error | undefined;
  const adapter: SQLiteAdapter = new Adapter({
    schema: fieldSchema,
    migrations: fieldMigrations,
    dbName: path,
    jsi: true,
    onSetUpError: (error: Error) => {
      refused = error;
    },
  });
  await adapter.initializingPromise;
  if (refused !== undefined) throw refused;
  let running = true;
  const steps: string[] = [];
  const { _dispatcher: dispatcher } = adapter as unknown as { _dispatcher: Dispatcher };
  const call = dispatcher.call.bind(dispatcher);
  dispatcher.call = (method, args, answer) => {
    if (!running) return;
    if (method !== 'batch') {
      call(method, args, (result) => {
        if (running) answer(result);
      });
      return;
    }
    const step = wordsOf(args[0] as Parameters<typeof wordsOf>[0]);
    steps.push(step);
    const befalls = trouble(step, steps.length);
    if (befalls === 'closedBefore') {
      running = false;
      return;
    }
    if (befalls === 'full') {
      answer({ error: new Error('database or disk is full') });
      return;
    }
    call(method, args, (result) => {
      if (befalls === 'closedAfter') running = false;
      else answer(result);
    });
  };
  return {
    database: createDatabase(adapter),
    steps,
    open: () => running,
    close: () => {
      running = false;
    },
  };
}
