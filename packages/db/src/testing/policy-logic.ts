/**
 * Judges a row-security policy by its logic, not its words: given what is known of some of its
 * conditions, can the policy still let the row through? `entity_id = any (…)` joined to a
 * permission by OR lets it through with the company refused; joined by AND it does not.
 *
 * It reads the text PostgreSQL prints for a policy (`pg_get_expr`), whose operators are always in
 * brackets, so no order of precedence is guessed. It answers `false` only when the policy cannot be
 * true; whatever it does not know may be true, so a shape it cannot read counts as open.
 */

/** `false`: false or null, which row security treats alike. `open`: may be true. */
export type Verdict = 'false' | 'open';

export interface Known {
  /** One condition with no AND, OR or NOT left in it, in the plain form of `plain()`. */
  condition: (text: string) => Verdict;
  /** Whether a query inside a policy can see any row of the table, by the table's read policies. */
  reads: (table: string) => Verdict;
}

type Token = string | Token[];

const TOKEN =
  /\s*('(?:[^']|'')*'|"(?:[^"]|"")*"|[A-Za-z_][\w$]*(?:\.(?:[A-Za-z_][\w$]*|"(?:[^"]|"")*"))*|\d+(?:\.\d+)?|::|<>|<=|>=|!=|\|\||->>|->|#>>|#>|@>|<@|&&|[^\s])/y;

function tokens(text: string): Token[] {
  const stack: Token[][] = [[]];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const match = TOKEN.exec(text);
    if (!match?.[1]) break;
    const top = stack.at(-1) ?? [];
    if (match[1] === '(') {
      const inner: Token[] = [];
      top.push(inner);
      stack.push(inner);
    } else if (match[1] === ')') stack.pop();
    else top.push(match[1]);
  }
  if (stack.length !== 1) throw new Error(`unbalanced brackets: ${text.slice(0, 80)}`);
  return stack[0] ?? [];
}

const word = (t: Token | undefined) => (typeof t === 'string' ? t.toUpperCase() : undefined);

/** `(x)`, `x::type`: x. */
function bare(list: Token[]): Token[] {
  let at = list;
  for (;;) {
    const cast = at.findIndex((t) => t === '::');
    // A cast at the end of the whole expression: `(…)::integer[]`, `'…'::text`.
    if (cast === 1 && at.slice(2).every((t) => typeof t === 'string' && /^[\w.\s[\]"]+$/.test(t))) {
      at = at.slice(0, 1);
    }
    const [only] = at;
    if (at.length === 1 && Array.isArray(only)) at = only;
    else return at;
  }
}

function split(list: Token[], by: string): Token[][] {
  const parts: Token[][] = [[]];
  let cases = 0;
  for (const t of list) {
    if (word(t) === 'CASE') cases += 1;
    if (word(t) === 'END') cases -= 1;
    if (cases === 0 && word(t) === by) parts.push([]);
    else parts.at(-1)?.push(t);
  }
  return parts;
}

/** A sub-select that only wraps a value, `( SELECT app.user_id() AS user_id)`: the value. */
function unwrapped(list: Token[]): Token[] | undefined {
  if (word(list[0]) !== 'SELECT' || list.some((t) => word(t) === 'FROM')) return undefined;
  const as = list.findIndex((t) => word(t) === 'AS');
  return list.slice(1, as === -1 ? undefined : as);
}

/** A condition's text with its casts, brackets and wrapping sub-selects taken away. */
export function plain(list: Token[]): string {
  const at = bare(list);
  const value = unwrapped(at);
  if (value) return plain(value);
  const words: string[] = [];
  for (let i = 0; i < at.length; i += 1) {
    const t = at[i];
    if (t === undefined) continue;
    if (t === '::') {
      i += 1;
      while (at[i + 1] === '[' || at[i + 1] === ']') i += 1;
      continue;
    }
    if (typeof t === 'string') words.push(t);
    else {
      const inner = plain(t);
      const previous = at[i - 1];
      const call = typeof previous === 'string' && /^[A-Za-z_"]/.test(previous);
      words.push(call || /\s/.test(inner) ? `(${inner})` : inner);
    }
  }
  return words.join(' ').replace(/ \(/g, '(').replace(/ ,/g, ',');
}

const some = (all: Verdict[]): Verdict => (all.includes('open') ? 'open' : 'false');
const every = (all: Verdict[]): Verdict => (all.includes('false') ? 'false' : 'open');

const strings = (list: Token[]): string[] =>
  list.flatMap((t) => (typeof t === 'string' ? [t] : strings(t)));

/**
 * Whether a WHERE names a column of a table outside its own FROM (`p.id = tasks.project_id`): a
 * sub-select that does not is the same for every row, so what it finds says nothing of this one.
 */
function tied(from: Token[], where: Token[]): boolean {
  const own = new Set(strings(from));
  return strings(where).some((t) => {
    const [table, column] = t.split('.');
    return (
      /^[A-Za-z_"]/.test(t) && column !== undefined && table !== 'app' && !own.has(table ?? '')
    );
  });
}

const CLAUSES = ['WHERE', 'GROUP', 'ORDER', 'LIMIT', 'HAVING', 'OFFSET', 'FOR'];

/**
 * Whether a sub-select can give a row: its tables can be read and its WHERE and ON can hold.
 * `matched` says the condition around it ties it to the row (`project_id in (select …)`).
 */
function rows(list: Token[], known: Known, matched: boolean): Verdict {
  if (list.some((t) => ['UNION', 'INTERSECT', 'EXCEPT', 'WITH'].includes(word(t) ?? ''))) {
    return 'open';
  }
  const clause = (name: string): Token[] => {
    const start = list.findIndex((t) => word(t) === name);
    if (start === -1) return [];
    const end = list.findIndex((t, i) => i > start && CLAUSES.includes(word(t) ?? ''));
    return list.slice(start + 1, end === -1 ? undefined : end);
  };
  const from = clause('FROM');
  const where = clause('WHERE');
  if (!matched && !tied(from, where)) return 'open';
  return every([source(from, known), where.length === 0 ? 'open' : evaluate(where, known)]);
}

/** A FROM clause: every table joined must be readable; an outer join promises nothing. */
function source(list: Token[], known: Known): Verdict {
  if (list.some((t) => ['LEFT', 'RIGHT', 'FULL', 'LATERAL'].includes(word(t) ?? ''))) return 'open';
  const verdicts: Verdict[] = [];
  let next = true;
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    if (t === undefined) continue;
    if (word(t) === 'ON') {
      const condition = list[i + 1];
      if (Array.isArray(condition)) verdicts.push(evaluate(condition, known));
      i += 1;
    } else if (word(t) === 'JOIN' || t === ',') next = true;
    else if (next && word(t) !== 'ONLY') {
      next = false;
      if (Array.isArray(t)) verdicts.push(word(t[0]) === 'SELECT' ? 'open' : source(t, known));
      else if (Array.isArray(list[i + 1])) i += 1;
      else verdicts.push(known.reads(t.replace(/^public\./, '')));
    }
  }
  return every(verdicts);
}

function evaluateCase(list: Token[], known: Known): Verdict {
  const outcomes: Verdict[] = [];
  let at = 1;
  const until = (...stops: string[]) => {
    const start = at;
    let depth = 0;
    while (at < list.length) {
      const w = word(list[at]);
      if (depth === 0 && w !== undefined && stops.includes(w)) break;
      if (w === 'CASE') depth += 1;
      if (w === 'END') depth -= 1;
      at += 1;
    }
    return list.slice(start, at);
  };
  if (word(list[1]) !== 'WHEN') return 'open';
  while (word(list[at]) === 'WHEN') {
    at += 1;
    const when = evaluate(until('THEN'), known);
    at += 1;
    const then = evaluate(until('WHEN', 'ELSE', 'END'), known);
    // A branch whose condition cannot hold is never taken; one that may hold may also not.
    if (when === 'open') outcomes.push(then);
  }
  if (word(list[at]) === 'ELSE') {
    at += 1;
    outcomes.push(evaluate(until('END'), known));
  }
  return some(outcomes);
}

function evaluate(raw: Token[], known: Known): Verdict {
  const list = bare(raw);
  const ors = split(list, 'OR');
  if (ors.length > 1) return some(ors.map((p) => evaluate(p, known)));
  const ands = split(list, 'AND');
  if (ands.length > 1) return every(ands.map((p) => evaluate(p, known)));
  const first = word(list[0]);
  const [, second] = list;
  if (first === 'CASE') return evaluateCase(list, known);
  if (first === 'EXISTS' && Array.isArray(second) && list.length === 2)
    return rows(second, known, false);
  if (first === 'SELECT') {
    const value = unwrapped(list);
    if (value) return evaluate(value, known);
    // A value read from a row: with no row it is null.
    return rows(list, known, false);
  }
  // `x IN ( SELECT … )`: with no row, nothing equals it.
  const last = list.at(-1);
  if (
    Array.isArray(last) &&
    word(last[0]) === 'SELECT' &&
    last.some((t) => word(t) === 'FROM') &&
    ['IN', 'ANY'].includes(word(list.at(-2)) ?? '') &&
    !list.some((t) => word(t) === 'NOT')
  ) {
    return rows(last, known, true);
  }
  if (first === 'FALSE' || first === 'NULL') return 'false';
  // NOT of a false or null condition may be true, and NOT of one that may be true may be too.
  if (first === 'NOT' || first === 'TRUE') return 'open';
  return known.condition(plain(list));
}

/** Whether a policy with this text can still let the row through. */
export function judge(text: string, known: Known): Verdict {
  return evaluate(tokens(text), known);
}
