import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { contentsOfCopy, type TableContents } from './contents';
import type { CopyStore } from './copy-store';
import type { ReadArchive } from './pg-tools';
import { CleanStartRefused, refuse } from './refusal';

/** A copy as its build named it when it was kept (infra/aws/backups.yaml). */
export interface NamedCopy {
  key: string;
  version: string;
  sha256: string;
  keptAt: Date;
}

const HOUR_MS = 60 * 60 * 1000;
/** How far two clocks may differ before a time counts as one that has not come yet. */
const CLOCKS_MS = 2 * 60 * 1000;

const KEPT_LINE =
  /^Kept (backups\/(production|local)\/(\d{4})\/(\d{2})\/(\d{2})\/(\d{8})T(\d{2})(\d{2})(\d{2})Z-\d+\.dump), version ([A-Za-z0-9._-]+) \(SHA-256 ([0-9a-f]{64})\)/;

/** The copy named by the last line of its build's log, pasted whole. */
export function readKeptLine(line: string, kind: 'hosted' | 'local'): NamedCopy {
  const match = KEPT_LINE.exec(line.trim());
  if (match === null) refuse('copy-not-named');
  const [
    ,
    key = '',
    place,
    year,
    month,
    day,
    date,
    hours,
    minutes,
    seconds,
    version = '',
    sha = '',
  ] = match;
  const keptAt = new Date(
    `${String(year)}-${String(month)}-${String(day)}T${String(hours)}:${String(minutes)}:${String(seconds)}Z`,
  );
  if (
    place !== (kind === 'hosted' ? 'production' : 'local') ||
    date !== `${String(year)}${String(month)}${String(day)}` ||
    Number.isNaN(keptAt.getTime())
  ) {
    refuse('copy-not-named');
  }
  return { key, version, sha256: sha, keptAt };
}

/**
 * Where the copy of a clean start is kept, and for how long: the backup removes every other copy
 * after a day (infra/aws/backups.yaml), so the owner puts this one beside them, under a name of its
 * own, before the run. It is this one that the run opens, so it is known to be there and whole.
 */
export const keptKey = (key: string) =>
  key.replace(/^backups\/(\w+)\/.*\/([^/]+)$/, 'clean-start/$1/$2');
const KEPT_DAYS = 30;
export const keptUntil = (keptAt: Date) => new Date(keptAt.getTime() + KEPT_DAYS * 24 * HOUR_MS);

/** Refuses a copy started more than an hour before `now`, the database's time. */
export function assertWithinTheHour(at: Date, now: Date): void {
  if (now.getTime() - at.getTime() > HOUR_MS) refuse('copy-too-old', at.toISOString());
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/**
 * When the dump was started, from its own head: before it read its first row. On Windows PostgreSQL
 * writes that time without its zone, which `pgRestore` sets to UTC everywhere.
 */
function startedAt(written: string): Date {
  const list = written.replaceAll('\r\n', '\n');
  const at = /^; Archive created at (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?: UTC)?$/m.exec(list);
  const started = new Date(`${at?.[1] ?? ''}T${at?.[2] ?? ''}Z`);
  if (at === null || !/^;\s+Format: CUSTOM$/m.test(list) || Number.isNaN(started.getTime())) {
    refuse('copy-does-not-open', 'it does not begin as a copy does');
  }
  return started;
}

/** A company's number and the microsecond its row was made, as the database gives it too. */
function companyOf(cells: Record<string, string>): string {
  const at = /^(\S+ \d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?\+00$/.exec(cells.created_at ?? '');
  if (at === null) refuse('copy-does-not-open', 'a time in it cannot be read');
  return `${cells.id ?? ''} ${at[1] ?? ''}.${(at[2] ?? '').padEnd(6, '0')}`;
}

export interface CheckedCopy extends NamedCopy {
  startedAt: Date;
  /** What it holds of each table, to be compared with the database when nothing can change. */
  contents: ReadonlyMap<string, TableContents>;
}

/**
 * Opens the copy that was named and refuses it unless it is there, holds the bytes its build wrote
 * down, reads from its first block to its last, was started within the hour, is of this database
 * and holds every one of its tables. The companies' rows are made on a database's first day, and
 * tell another project's copy by name; that the copy holds what is in the database now is for
 * `differingTables()` to say.
 *
 * With `anyAge` its hour is not asked for: the look opens whatever copy is named, one that goes
 * after a day too. The way back opens the one that is kept, on a database whose own companies are
 * new and say nothing about it.
 */
export async function checkCopy(
  copy: NamedCopy,
  from: {
    store: CopyStore;
    read: ReadArchive;
    now: Date;
    companies?: readonly string[];
    tables: readonly string[];
    anyAge?: 'kept' | 'any';
  },
): Promise<CheckedCopy> {
  const withinTheHour = (at: Date) => {
    if (from.anyAge === undefined) assertWithinTheHour(at, from.now);
  };
  if (copy.keptAt.getTime() - from.now.getTime() > CLOCKS_MS) {
    refuse('copy-does-not-open', 'its time has not come yet');
  }
  withinTheHour(copy.keptAt);
  const found = await from.store.open(copy, from.anyAge === 'any');
  if (found.state === 'missing') refuse('copy-missing');
  if (found.state === 'full') refuse('disk-full');
  if (found.state === 'shut') refuse('copy-does-not-open');
  try {
    const sha256 = await sha256Of(found.file).catch(() => undefined);
    if (sha256 !== copy.sha256) refuse('copy-does-not-open', 'its SHA-256 differs');
    let list: string;
    let contents: Map<string, TableContents>;
    const companies: string[] = [];
    try {
      list = await from.read.list(found.file);
      contents = await contentsOfCopy(from.read.data(found.file), {
        table: 'public.entities',
        row: (cells) => companies.push(companyOf(cells)),
      });
    } catch (error) {
      if (error instanceof CleanStartRefused) throw error;
      refuse('copy-does-not-open', undefined, error);
    }
    const started = startedAt(list);
    if (started.getTime() - copy.keptAt.getTime() > CLOCKS_MS) {
      refuse('copy-does-not-open', 'it was started after it was kept');
    }
    withinTheHour(started);
    if (companies.length === 0) refuse('copy-incomplete', 'no company is in it');
    if (
      from.companies !== undefined &&
      companies.sort().join() !== [...from.companies].sort().join()
    ) {
      refuse('copy-other-project');
    }
    const lacking = from.tables.filter((table) => !contents.has(table));
    if (lacking.length > 0) refuse('copy-incomplete', lacking.slice(0, 5).join(', '));
    return { ...copy, startedAt: started, contents };
  } finally {
    found.done();
  }
}
