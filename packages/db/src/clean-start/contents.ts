import { createHash } from 'node:crypto';
import type postgres from 'postgres';
import { refuse } from './refusal';

/** What one table holds: its columns, its number of rows, and a sum over every row's text. */
export interface TableContents {
  columns: string;
  rows: number;
  /** Two tables with the same rows have the same sum, in whatever order the rows come. */
  sum: string;
}

type Chunks = AsyncIterable<Uint8Array | string>;

/**
 * Calls `line` with each line of a stream, as bytes and without its end. On Windows a program may
 * end its lines with a carriage return too; one inside a value is always written as `\r`.
 */
async function eachLine(chunks: Chunks, whole: (text: Buffer) => void): Promise<void> {
  const line = (text: Buffer) => {
    whole(text.at(-1) === 0x0d ? text.subarray(0, -1) : text);
  };
  let rest = Buffer.alloc(0);
  for await (const chunk of chunks) {
    const bytes = Buffer.concat([rest, typeof chunk === 'string' ? Buffer.from(chunk) : chunk]);
    let from = 0;
    for (let end = bytes.indexOf(10, from); end !== -1; end = bytes.indexOf(10, from)) {
      line(bytes.subarray(from, end));
      from = end + 1;
    }
    rest = bytes.subarray(from);
  }
  if (rest.length > 0) line(rest);
}

const LIMIT = 1n << 128n;
function adding() {
  let rows = 0;
  let sum = 0n;
  return {
    add(row: Buffer) {
      rows += 1;
      sum =
        (sum + BigInt(`0x${createHash('sha256').update(row).digest('hex').slice(0, 32)}`)) % LIMIT;
    },
    held: () => ({ rows, sum: sum.toString(16) }),
  };
}

/** The line that opens a table's rows. Only names and quotes are let through: it is asked for again. */
const COPY_HEAD = /^COPY ((?:\w+|"[\w ]+")\.(?:\w+|"[\w ]+")) \(([\w", ]+)\) FROM stdin;$/;
const plain = (name: string) => name.replaceAll('"', '');

/**
 * Reads the data of a whole copy as `pg_restore --data-only` writes it, to its last line, and
 * answers what each table holds. `keep` gets every row of the one table named.
 */
export async function contentsOfCopy(
  data: Chunks,
  keep: { table: string; row: (cells: Record<string, string>) => void },
): Promise<Map<string, TableContents>> {
  const tables = new Map<string, TableContents>();
  let open: { name: string; columns: string; rows: ReturnType<typeof adding> } | undefined;
  await eachLine(data, (line) => {
    if (open === undefined) {
      const text = line.toString('utf8');
      if (!text.startsWith('COPY ')) return;
      const head = COPY_HEAD.exec(text);
      if (head === null) refuse('copy-does-not-open', 'a table in it cannot be read');
      open = { name: plain(head[1] ?? ''), columns: head[2] ?? '', rows: adding() };
      return;
    }
    if (line.length === 2 && line[0] === 0x5c && line[1] === 0x2e) {
      tables.set(open.name, { columns: open.columns, ...open.rows.held() });
      open = undefined;
      return;
    }
    open.rows.add(line);
    if (open.name === keep.table) {
      const cells = line.toString('utf8').split('\t');
      keep.row(
        Object.fromEntries(open.columns.split(', ').map((c, i) => [plain(c), cells[i] ?? ''])),
      );
    }
  });
  if (open !== undefined) refuse('copy-does-not-open', 'it ends in the middle of a table');
  return tables;
}

/**
 * The tables whose rows are not, one for one and letter for letter, the rows the copy holds. The
 * server writes them for this tool as it wrote them for the copy, so any row added, changed or
 * taken away since shows, whatever its times say.
 */
export async function differingTables(
  tx: postgres.ISql,
  tables: readonly { name: string; plain: string }[],
  copy: ReadonlyMap<string, TableContents>,
): Promise<string[]> {
  // As `pg_dump` sets them before it reads; the backup's session keeps the server's time, UTC.
  await tx`set local timezone = 'UTC'`;
  await tx`set local datestyle = 'ISO'`;
  await tx`set local intervalstyle = 'postgres'`;
  await tx`set local extra_float_digits = 3`;
  const columns = new Map(
    (
      await tx<{ plain: string; columns: string[] }[]>`
        select n.nspname || '.' || c.relname as plain,
               array_agg(a.attname::text order by a.attnum) as columns
          from pg_attribute a join pg_class c on c.oid = a.attrelid
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname || '.' || c.relname = any (${tables.map((t) => t.plain)})
           and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
         group by 1`
    ).map((row) => [row.plain, row.columns] as const),
  );
  const differing: string[] = [];
  for (const table of tables) {
    const held = copy.get(table.plain);
    // A column the copy lacks is work the copy lacks.
    const same =
      held !== undefined &&
      plain(held.columns).split(', ').sort().join() ===
        [...(columns.get(table.plain) ?? [])].sort().join();
    if (!same) {
      differing.push(table.plain);
      continue;
    }
    const rows = adding();
    const stream = await tx.unsafe(`copy ${table.name} (${held.columns}) to stdout`).readable();
    await eachLine(stream as Chunks, (line) => {
      rows.add(line);
    });
    const now = rows.held();
    if (now.rows !== held.rows || now.sum !== held.sum) differing.push(table.plain);
  }
  return differing;
}
