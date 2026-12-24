import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { devNull } from 'node:os';
import type { CopyStore } from './copy-store';
import type { ReadArchive } from './pg-tools';
import { refuse } from './refusal';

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

/** Refuses a copy started more than an hour before `now`, the database's time. */
export function assertWithinTheHour(at: Date, now: Date): void {
  if (now.getTime() - at.getTime() > HOUR_MS) refuse('copy-too-old', at.toISOString());
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** When the dump was started, from its own head: before it read its first row. */
function startedAt(list: string): Date {
  const at = /^; Archive created at (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/m.exec(list);
  const started = new Date(`${at?.[1] ?? ''}T${at?.[2] ?? ''}Z`);
  if (at === null || !/^;\s+Format: CUSTOM$/m.test(list) || Number.isNaN(started.getTime())) {
    refuse('copy-does-not-open', 'it does not begin as a copy does');
  }
  return started;
}

/**
 * When each company's row was made, to the microsecond, as the copy holds it. The seed makes them on
 * a database's first day and nothing changes them after, so no two databases share these times: they
 * tell whose copy this is, which no name in a copy does.
 */
function companiesIn(data: string): string[] {
  const match = /^COPY public\.entities \(([^)]*)\) FROM stdin;\n([\s\S]*?)^\\\.$/m.exec(data);
  const columns = (match?.[1] ?? '').split(', ').map((c) => c.replaceAll('"', ''));
  const [id, made] = [columns.indexOf('id'), columns.indexOf('created_at')];
  if (match === null || id < 0 || made < 0) refuse('copy-does-not-open', 'no company is in it');
  return (match[2] ?? '')
    .split('\n')
    .filter((row) => row !== '')
    .map((row) => {
      const cells = row.split('\t');
      const at = /^(\S+ \d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?\+00$/.exec(cells[made] ?? '');
      if (at === null) refuse('copy-does-not-open', 'a time in it cannot be read');
      return `${cells[id] ?? ''} ${at[1] ?? ''}.${(at[2] ?? '').padEnd(6, '0')}`;
    })
    .sort();
}

export interface CheckedCopy extends NamedCopy {
  startedAt: Date;
}

/**
 * Opens the copy that was named and refuses it unless it is there, holds the bytes its build wrote
 * down, reads from its first block to its last, was started within the hour, is of this database
 * and holds every one of its tables.
 */
export async function checkCopy(
  copy: NamedCopy,
  from: {
    store: CopyStore;
    read: ReadArchive;
    now: Date;
    companies: readonly string[];
    tables: readonly string[];
  },
): Promise<CheckedCopy> {
  if (copy.keptAt.getTime() - from.now.getTime() > CLOCKS_MS) {
    refuse('copy-does-not-open', 'its time has not come yet');
  }
  assertWithinTheHour(copy.keptAt, from.now);
  const found = await from.store.open(copy);
  if (found.state === 'missing') refuse('copy-missing');
  if (found.state === 'shut') refuse('copy-does-not-open');
  try {
    const sha256 = await sha256Of(found.file).catch(() => undefined);
    if (sha256 !== copy.sha256) refuse('copy-does-not-open', 'its SHA-256 differs');
    let list: string;
    let entities: string;
    try {
      list = await from.read(['--list', found.file]);
      entities = await from.read([
        '--data-only',
        '--schema=public',
        '--table=entities',
        '--file=-',
        found.file,
      ]);
      // The whole copy, written nowhere: a block that is damaged further in stops it.
      await from.read([`--file=${devNull}`, found.file]);
    } catch (error) {
      refuse('copy-does-not-open', undefined, error);
    }
    const started = startedAt(list);
    if (started.getTime() - copy.keptAt.getTime() > CLOCKS_MS) {
      refuse('copy-does-not-open', 'it was started after it was kept');
    }
    assertWithinTheHour(started, from.now);
    if (companiesIn(entities).join() !== [...from.companies].sort().join()) {
      refuse('copy-other-project');
    }
    const held = new Set(
      [...list.matchAll(/^\d+; \d+ \d+ TABLE DATA (\S+) (\S+) \S+$/gm)].map(
        ([, schema, table]) => `${schema ?? ''}.${table ?? ''}`,
      ),
    );
    const lacking = from.tables.filter((table) => !held.has(table));
    if (lacking.length > 0) refuse('copy-incomplete', lacking.slice(0, 5).join(', '));
    return { ...copy, startedAt: started };
  } finally {
    found.done();
  }
}
