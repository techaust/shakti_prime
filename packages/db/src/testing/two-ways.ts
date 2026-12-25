import { sqlTokens, sqlUse } from './sql-writes';

/**
 * What each of the two ways a person's records go empties, read from the functions themselves
 * (docs/runs/phase7/fu-erase-assistants.md, point 1): the erasure somebody asked for and the
 * clean-up of customers gone quiet. `packages/db/tests/security/two-ways.test.ts` compares them,
 * so a table or a column that one of them takes and the other does not fails until it is added to
 * both, or stands in `ONE_WAY_ONLY` with why.
 */
export const TWO_WAYS = {
  erasure: 'app.erase_privacy_subject',
  cleanUp: 'app.anonymise_stale_leads',
} as const;
export type Way = keyof typeof TWO_WAYS;

/** The one function both call for what the assistants wrote and what was said on WhatsApp. */
export const ONE_PLACE = 'app.erase_assistant_words';
/** The tables only that function writes; neither way has a statement of its own on one. */
export const ONE_PLACE_TABLES = ['agent_actions', 'whatsapp_messages'] as const;

/**
 * `table.column` for each column an update sets, `table (rows)` for a delete. An insert empties
 * nothing. `with`, `returning` and the row a trigger changes are not read.
 */
export function emptied(sql: string): string[] {
  const t = sqlTokens(sql);
  const text = (i: number) => (t[i]?.kind === 'string' ? undefined : t[i]?.text);
  const found = new Set<string>();
  for (let i = 0; i < t.length; i += 1) {
    const deletes = text(i) === 'delete' && text(i + 1) === 'from';
    if (!deletes && (text(i) !== 'update' || ['for', 'key', 'do'].includes(text(i - 1) ?? ''))) {
      continue;
    }
    let at = i + (deletes ? 2 : 1);
    let table = text(at) ?? '';
    while (text(at + 1) === '.') {
      table += `.${text(at + 2) ?? ''}`;
      at += 2;
    }
    table = table.replace(/^public\./, '');
    if (deletes) {
      found.add(`${table} (rows)`);
      continue;
    }
    while (text(at) !== 'set' && at < t.length) at += 1;
    // Each column stands after `set`, or after a comma outside every bracket.
    let depth = 0;
    let column = true;
    for (at += 1; at < t.length; at += 1) {
      const now = text(at);
      if (now === '(' || now === '[' || now === 'case') depth += 1;
      else if (now === ')' || now === ']' || (now === 'end' && depth > 0)) depth -= 1;
      else if (depth === 0 && (now === ';' || now === 'where' || now === 'from')) break;
      else if (depth === 0 && now === ',') column = true;
      else if (column && now !== undefined) {
        found.add(`${table}.${now}`);
        column = false;
      }
    }
  }
  return [...found];
}

/** All a function empties, itself and through every function it calls, and which function does. */
export function emptiedBy(
  start: string,
  bodies: ReadonlyMap<string, string>,
): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, string[]>();
  const seen = new Set<string>();
  const read = (name: string) => {
    const body = bodies.get(name);
    if (body === undefined || seen.has(name)) return;
    seen.add(name);
    for (const what of emptied(body)) found.set(what, [...(found.get(what) ?? []), name]);
    for (const call of sqlUse(body).calls) read(call);
  };
  read(start);
  return found;
}

/** Stamps of the change itself, which empty nothing. */
const STAMPS = /\.(updated_by|updated_at)$/;

/** What one way empties and the other does not. */
export function oneWayOnly(bodies: ReadonlyMap<string, string>): Record<Way, string[]> {
  const erasure = emptiedBy(TWO_WAYS.erasure, bodies);
  const cleanUp = emptiedBy(TWO_WAYS.cleanUp, bodies);
  const only = (one: ReadonlyMap<string, unknown>, other: ReadonlyMap<string, unknown>) =>
    [...one.keys()].filter((w) => !other.has(w) && !STAMPS.test(w)).sort();
  return { erasure: only(erasure, cleanUp), cleanUp: only(cleanUp, erasure) };
}

/**
 * What one way empties and the other does not, on purpose. Anything else that only one of them
 * takes is a gap.
 */
export const ONE_WAY_ONLY: Readonly<Record<Way, Readonly<Record<string, string>>>> = {
  erasure: {
    'account_contacts (rows)':
      'The person leaves a customer others share. The clean-up takes a customer with all its people.',
    'accounts.erasure_reached_at': 'The mark that an erasure somebody asked for was here.',
    'notifications (rows)':
      'The notices about what was erased. At the clean-up they are long past their own period.',
    'privacy_request_items.done_at': 'The request itself; the clean-up has none.',
    'privacy_request_items.said': 'The request itself; the clean-up has none.',
    'privacy_requests.erased_at': 'The request itself; the clean-up has none.',
    'privacy_requests.erasure_json': 'The request itself; the clean-up has none.',
    'privacy_requests.ready_at': 'The request itself; the clean-up has none.',
    'whatsapp_threads.contact_phone_id':
      'A chat that stays with another person of a shared number. The clean-up leaves no one.',
  },
  cleanUp: {
    'files.scan_result':
      'The last digits kept from a file whose bytes went before. Only the files’ job may change that column, so an erasure asked for by a person marks the bytes due once more (`files.bytes_pending`) and the next sweep takes the digits (`app.erased_files_gone()`).',
    'opportunities.retention_kept_at': 'Whether the clean-up keeps a lead, its own record.',
    'opportunities.retention_kept_reason': 'Whether the clean-up keeps a lead, its own record.',
  },
};
