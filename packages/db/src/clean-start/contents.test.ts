import { describe, expect, it } from 'vitest';
import { contentsOfCopy } from './contents';

const keep = { table: 'public.entities', row: () => undefined };
async function* pieces(text: string, size: number) {
  const bytes = Buffer.from(text);
  await Promise.resolve();
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}
const read = (text: string, size = 7) => contentsOfCopy(pieces(text, size), keep);

const DATA = `SET client_encoding = 'UTF8';

COPY public.entities (id, "to") FROM stdin;
1\tजयपुर
2\t\\\\.
\\.

COPY audit_partitions."odd name" (id) FROM stdin;
\\.

SELECT pg_catalog.setval('public.a_seq', 3, true);
`;

describe('contentsOfCopy', () => {
  it('reads each table however the stream is cut, and gives the rows of the one asked for', async () => {
    const rows: unknown[] = [];
    for (const size of [1, 3, 4096]) {
      const tables = await contentsOfCopy(pieces(DATA, size), {
        table: 'public.entities',
        row: (cells) => rows.push(cells),
      });
      expect([...tables].map(([name, { rows: n }]) => [name, n])).toEqual([
        ['public.entities', 2],
        ['audit_partitions.odd name', 0],
      ]);
    }
    expect(rows.slice(0, 2)).toEqual([
      { id: '1', to: 'जयपुर' },
      { id: '2', to: '\\\\.' },
    ]);
  });

  it('sums the same rows alike in any order, and any other rows differently', async () => {
    const sum = async (rows: string[]) =>
      (await read(`COPY public.t (id, n) FROM stdin;\n${rows.join('\n')}\n\\.\n`)).get('public.t');
    const held = await sum(['1\ta', '2\tb', '2\tb']);
    expect(await sum(['2\tb', '1\ta', '2\tb'])).toEqual(held);
    for (const other of [
      ['1\ta', '2\tb'],
      ['1\ta', '1\ta', '2\tb'],
      ['1\ta', '2\tb', '2\tc'],
    ]) {
      expect(await sum(other)).not.toEqual(held);
    }
  });

  it('reads the same from a program that ends its lines as Windows does', async () => {
    const plain = await read(DATA);
    expect(await read(DATA.replaceAll('\n', '\r\n'))).toEqual(plain);
    // One inside a value is written as two letters, and still counts.
    const other = DATA.replace('1\t', '1\\r\t');
    expect((await read(other)).get('public.entities')).not.toEqual(plain.get('public.entities'));
  });

  it('refuses a copy that ends inside a table, and a table whose head holds anything but names', async () => {
    for (const text of [
      'COPY public.t (id) FROM stdin;\n1\n',
      'COPY (select 1) (id) FROM stdin;\n\\.\n',
      'COPY public.t (id) FROM stdin; drop table t;\n\\.\n',
      'COPY public.t (id) FROM program;\n\\.\n',
    ]) {
      await expect(read(text)).rejects.toMatchObject({ code: 'copy-does-not-open' });
    }
  });
});
