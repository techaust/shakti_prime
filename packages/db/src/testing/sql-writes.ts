/**
 * Reads what a piece of SQL writes and calls: a function's body as the catalogue holds it, or a
 * statement a command sends. It reads words, not text, so a comment, a string, a line break or
 * quotes around a name change nothing. It does not run the SQL, so a table named only at run time
 * comes back in `unread`, for the caller to refuse or explain.
 */
export interface SqlToken {
  kind: 'word' | 'name' | 'string' | 'sign';
  /** A word in lower case, a quoted name as it stands, a string or a sign. */
  text: string;
}

export interface SqlUse {
  /** Tables written, `schema.table`, or `table` when no schema is named. */
  tables: string[];
  /** Names in front of a bracket: `schema.function`, or `function` when no schema is named. */
  calls: string[];
  /** Writes whose table is no name: a parameter, a gap or a sub-query. */
  unread: string[];
}

const SIGNS = [
  '::',
  ':=',
  '<>',
  '<=',
  '>=',
  '!=',
  '||',
  '<@',
  '@>',
  '&&',
  '->>',
  '->',
  '#>>',
  '#>',
];

export function sqlTokens(sql: string): SqlToken[] {
  const found: SqlToken[] = [];
  let at = 0;
  const upTo = (end: number) => {
    const text = sql.slice(at, end);
    at = end;
    return text;
  };
  while (at < sql.length) {
    const rest = sql.slice(at, at + 64);
    if (/^\s/.test(rest)) at += 1;
    else if (rest.startsWith('--')) {
      const end = sql.indexOf('\n', at);
      at = end === -1 ? sql.length : end;
    } else if (rest.startsWith('/*')) {
      // Block comments nest in PostgreSQL.
      let depth = 0;
      do {
        if (sql.startsWith('/*', at)) {
          depth += 1;
          at += 2;
        } else if (sql.startsWith('*/', at)) {
          depth -= 1;
          at += 2;
        } else at += 1;
      } while (depth > 0 && at < sql.length);
    } else if (rest.startsWith("'") || /^[eE]'/.test(rest)) {
      const escapes = !rest.startsWith("'");
      let end = at + (escapes ? 2 : 1);
      while (end < sql.length) {
        if (escapes && sql[end] === '\\') end += 2;
        else if (sql[end] !== "'") end += 1;
        else if (sql[end + 1] === "'") end += 2;
        else break;
      }
      found.push({ kind: 'string', text: upTo(end + 1) });
    } else if (rest.startsWith('"')) {
      let end = at + 1;
      while (end < sql.length && (sql[end] !== '"' || sql[end + 1] === '"')) {
        end += sql[end] === '"' ? 2 : 1;
      }
      found.push({
        kind: 'name',
        text: upTo(end + 1)
          .slice(1, -1)
          .replaceAll('""', '"'),
      });
    } else {
      const dollar = /^\$(?:[A-Za-z_]\w*)?\$/.exec(rest)?.[0];
      const word = /^[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*/.exec(sql.slice(at))?.[0];
      if (dollar !== undefined) {
        const end = sql.indexOf(dollar, at + dollar.length);
        found.push({
          kind: 'string',
          text: upTo(end === -1 ? sql.length : end + dollar.length),
        });
      } else if (word !== undefined) {
        at += word.length;
        found.push({ kind: 'word', text: word.toLowerCase() });
      } else {
        const sign = SIGNS.find((s) => rest.startsWith(s)) ?? rest.slice(0, 1);
        at += sign.length;
        found.push({ kind: 'sign', text: sign });
      }
    }
  }
  return found;
}

const isName = (t: SqlToken | undefined) => t?.kind === 'word' || t?.kind === 'name';

/** `for update`, `for no key update`, `do update`: a lock or a conflict, no table of its own. */
const NOT_A_WRITE = ['for', 'key', 'do'];

export function sqlUse(sql: string): SqlUse {
  const t = sqlTokens(sql);
  const use: SqlUse = { tables: [], calls: [], unread: [] };
  const is = (i: number, word: string) => t[i]?.kind === 'word' && t[i].text === word;
  const nameAt = (i: number): { name: string; next: number } | undefined => {
    if (!isName(t[i])) return undefined;
    let name = t[i]?.text ?? '';
    let next = i + 1;
    while (t[next]?.text === '.' && t[next]?.kind === 'sign' && isName(t[next + 1])) {
      name += `.${t[next + 1]?.text ?? ''}`;
      next += 2;
    }
    return { name, next };
  };
  const write = (from: number): number => {
    let i = from;
    while (is(i, 'only') || is(i, 'table')) i += 1;
    const target = nameAt(i);
    if (target === undefined) {
      use.unread.push(
        t
          .slice(Math.max(0, from - 2), from + 6)
          .map((x) => x.text)
          .join(' '),
      );
      return i;
    }
    use.tables.push(target.name.replace(/^public\./, ''));
    return target.next;
  };
  for (let i = 0; i < t.length; i += 1) {
    if (is(i, 'insert') && is(i + 1, 'into')) write(i + 2);
    else if (is(i, 'merge') && is(i + 1, 'into')) write(i + 2);
    else if (is(i, 'delete') && is(i + 1, 'from')) write(i + 2);
    else if (is(i, 'update')) {
      const before = t[i - 1];
      const locks = before?.kind === 'word' && NOT_A_WRITE.includes(before.text);
      // `do update set`, and `when matched then update set` of a merge, whose table is read above.
      if (!locks && !is(i + 1, 'set')) write(i + 1);
    } else if (is(i, 'truncate')) {
      let next = write(i + 1);
      while (t[next]?.text === ',') next = write(next + 1);
    } else if (is(i, 'copy') && isName(t[i + 1])) write(i + 1);
    const call = nameAt(i);
    if (call && t[call.next]?.text === '(' && t[i - 1]?.text !== '.') use.calls.push(call.name);
  }
  return use;
}
