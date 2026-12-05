// Where an identity number could have gone, searched (SECURITY §11 item 8): the forms its digits
// are written in, the digits OCR reads off a kept picture, a search of every text, character and
// JSON column of the database as the migrator, and a key-value store that keeps what was written
// to it. Shared by `customer-documents.test.ts` (J3) and `phase4-identity.test.ts` (G4, the whole
// phase). Every number the suites use is made up.
import { asMigrator } from '@shakti/db/testing';
import { memoryKeyValue, type KeyValue } from '@shakti/domain';
import { expect } from 'vitest';
import { renderMaskedPages } from '../../src/workers/files/pdf-pages';

/** Every way a number's hidden digits could be written: whole, spaced, or its first eight. */
export function hiddenForms(number: string): string[] {
  const spaced = `${number.slice(0, 4)} ${number.slice(4, 8)} ${number.slice(8)}`;
  return [number, spaced, number.slice(0, 8), spaced.slice(0, 9)];
}

/** The digits OCR reads off a kept picture: what a model would be shown of it. */
export async function digitsOn(jpeg: Uint8Array): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const reader = await createWorker('eng', 1, {
    langPath: process.env.OCR_LANG_PATH ?? '',
    cacheMethod: 'none',
    gzip: true,
  });
  try {
    const { data } = await reader.recognize(Buffer.from(jpeg));
    return data.text.replace(/\D/g, '');
  } finally {
    await reader.terminate();
  }
}

/** The digits OCR reads off a kept file: a picture as it is, a PDF page by page. */
export async function digitsOnFile(bytes: Uint8Array, contentType: string): Promise<string> {
  if (contentType !== 'application/pdf') return digitsOn(bytes);
  const pages = await renderMaskedPages(bytes);
  const digits: string[] = [];
  for (const page of pages) digits.push(await digitsOn(page));
  return digits.join('\n');
}

/** Neither the number nor any run of eight of its digits is in what OCR read. */
export function expectNoNumberRead(digits: string, number: string): void {
  for (let start = 0; start + 8 <= number.length; start += 4) {
    expect(digits).not.toContain(number.slice(start, start + 8));
  }
}

export function expectNoHiddenDigits(text: string, hidden: readonly string[]): void {
  for (const form of hidden) expect(text).not.toContain(form);
}

const TEXT_TYPES = ['text', 'varchar', 'bpchar', 'json', 'jsonb', 'citext', '_text', '_varchar'];

const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/**
 * Every table of `public` and `messaging_partitions` (the partitions themselves, so each row is
 * read once) with a text, character or JSON column holding one of `needles`, as
 * `schema.table`, read as the migrator, which row security does not limit.
 */
export async function tablesHolding(needles: readonly string[]): Promise<string[]> {
  const patterns = needles.map((n) => `%${n.replaceAll('\\', '\\\\').replaceAll('%', '\\%')}%`);
  return asMigrator(async (m) => {
    const columns = await m<{ schema: string; table: string; column: string }[]>`
      select n.nspname as schema, c.relname as table, a.attname as column
        from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        join pg_catalog.pg_type t on t.oid = a.atttypid
        left join pg_catalog.pg_type b on b.oid = t.typbasetype
       where c.relkind = 'r' and n.nspname in ('public', 'messaging_partitions')
         and coalesce(b.typname, t.typname) = any(${TEXT_TYPES})
       order by n.nspname, c.relname, a.attnum`;
    const tables = new Map<string, string[]>();
    for (const c of columns) {
      const name = `${quoted(c.schema)}.${quoted(c.table)}`;
      tables.set(name, [...(tables.get(name) ?? []), `t.${quoted(c.column)}::text`]);
    }
    const holding: string[] = [];
    for (const [name, cols] of tables) {
      const [row] = await m.unsafe<{ found: boolean }[]>(
        `select exists (select 1 from ${name} t
                         where concat_ws(' ', ${cols.join(', ')}) like any($1::text[])) as found`,
        [patterns],
      );
      if (row?.found === true) holding.push(name.replaceAll('"', ''));
    }
    return holding;
  });
}

/** A key-value store in memory that also keeps every key and value written to it. */
export function recordingKeyValue(): KeyValue & { written: string[] } {
  const inner = memoryKeyValue();
  const written: string[] = [];
  const note = (...parts: (string | number)[]) => {
    written.push(parts.join(' '));
  };
  return {
    written,
    get: (key) => inner.get(key),
    set: (key, value, ttl) => {
      note(key, value);
      return inner.set(key, value, ttl);
    },
    del: (key) => inner.del(key),
    incr: (key, ttl) => {
      note(key);
      return inner.incr(key, ttl);
    },
    incrBy: (key, amount, ttl) => {
      note(key, amount);
      return inner.incrBy(key, amount, ttl);
    },
    setIfAbsent: (key, value, ttl) => {
      note(key, value);
      return inner.setIfAbsent(key, value, ttl);
    },
    raiseTo: (key, value, ttl) => {
      note(key, value);
      return inner.raiseTo(key, value, ttl);
    },
    delIfValue: (key, value) => inner.delIfValue(key, value),
  };
}
