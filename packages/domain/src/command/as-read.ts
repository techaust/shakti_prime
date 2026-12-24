import { createHash } from 'node:crypto';
import { AsReadChange, DomainError, type AsReadBy } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { canonicalJson } from '../idempotency/hash';
import type { CommandContext } from './context';

/*
 * What a person read is what happens. A press sends the facts its page showed (`seen`), and the
 * command holds them to the same facts read again under its lock. How a command, its page and its
 * test use this: AGENTS.md §5, "What the page showed".
 */

/** A number as people write one. `007` is a code, not a number, and is compared as text. */
const DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/;

/** An instant as JSON or as Postgres writes it; a day alone (`2026-12-24`) has no instant. */
const INSTANT =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:(Z)|([+-]\d{2}):?(\d{2})?)$/;

function decimalMeaning(sign: string, whole: string, fraction = ''): string {
  const rest = fraction.replace(/0+$/, '');
  const digits = rest === '' ? whole : `${whole}.${rest}`;
  return `n:${digits === '0' ? '' : sign}${digits}`;
}

function textMeaning(text: string): string {
  const decimal = DECIMAL.exec(text);
  if (decimal) return decimalMeaning(decimal[1] ?? '', decimal[2] ?? '', decimal[3]);
  const instant = INSTANT.exec(text);
  if (instant) {
    const [, day = '', time = '', utc, hours, minutes = '00'] = instant;
    const at = Date.parse(`${day}T${time}${utc ?? `${hours ?? '+00'}:${minutes}`}`);
    if (!Number.isNaN(at)) return `t:${String(at)}`;
  }
  return `s:${text}`;
}

/**
 * A fact by what it means, not how it is written: `10`, `"10"` and `"10.000"` are one quantity, a
 * `Date` and its ISO text one instant (to the millisecond), a value left out and null one absence.
 * A list keeps its order; a DTO whose list has none sorts it, and a `Set` or a `Map` is refused.
 * Text that reads as a number counts as one, so a code of that kind (a clause `1.10`) is given a
 * letter before it by the page's query and by the command's `now`, never by the DTO.
 */
function meaningOf(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return `t:${String(value.getTime())}`;
  if (typeof value === 'number' || typeof value === 'bigint') return textMeaning(String(value));
  if (typeof value === 'string') return textMeaning(value);
  if (Array.isArray(value)) return value.map(meaningOf);
  if (typeof value === 'boolean') return value;
  if (isPlain(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, v]) => [key, meaningOf(v)] as const)
        .filter(([, v]) => v !== null),
    );
  }
  // Two sets would have nothing to compare, so any two would be the same.
  throw new DomainError('internal', 'a fact is neither a value, a list nor a plain record');
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const meansTheSame = (a: unknown, b: unknown): boolean =>
  canonicalJson(meaningOf(a)) === canonicalJson(meaningOf(b));

/**
 * One word for facts too long to send back whole (the prices of a list): the page's query answers
 * it, the press returns it as a fact of `seen`, and the command makes it again under its lock.
 * Never of a fact its reader may not see: a rate has few enough values to be guessed from it.
 */
export function markOf(facts: unknown): string {
  return createHash('sha256')
    .update(canonicalJson(meaningOf(facts)))
    .digest('base64url');
}

/** Who changed the facts last, and when: `lastChangeOf()` the rows they were read from. */
export interface ChangedBy {
  id?: string | null | undefined;
  at?: Date | string | null | undefined;
}

/** The columns of a row that say who changed it, as every table with `actors` has them. */
export interface ChangedRow {
  createdBy: string | null;
  createdAt: Date | string;
  updatedBy: string | null;
  updatedAt: Date | string;
}

/**
 * Who changed one of these rows last, and when: every row that `now` was read from, the header and
 * its lines. A line changed alone leaves the header as it was, which would name the wrong person
 * and a time before the page was opened. A row that nobody has changed since is its maker's.
 */
export function lastChangeOf(rows: readonly ChangedRow[]): ChangedBy {
  const time = (at: Date | string) => new Date(at).getTime();
  const [first, ...rest] = rows;
  if (first === undefined) return {};
  const last = rest.reduce(
    (newest, row) => (time(row.updatedAt) > time(newest.updatedAt) ? row : newest),
    first,
  );
  const asMade = time(last.updatedAt) === time(last.createdAt);
  return { id: last.updatedBy ?? (asMade ? last.createdBy : null), at: last.updatedAt };
}

/** A page's DTO: an object of facts. */
type Facts = z.ZodType<Record<string, unknown>>;

export interface AsReadCheck<D extends Facts> {
  /** The facts the page showed, from the input: every one of the DTO. */
  seen: NoInfer<z.input<D>>;
  /** The same facts, read again under the lock. */
  now: Record<string, unknown>;
  /**
   * The page's own DTO **for this caller**: what they may read, and nothing else. A plain
   * `z.object` drops the rest from both sides, so it is neither compared, named nor given. It takes
   * what it gives (a transform run twice changes nothing more), and none of its facts is optional.
   */
  dto: D;
  /**
   * Nothing where one of the rows keeps no such columns, or where the page shows neither a name nor
   * a time: a time alone tells that something they may not read has changed.
   */
  by: ChangedBy;
  /** Its sentence under `errors.*`, where `changed_since_read` does not say it. */
  reason?: string;
}

/** The command's own fault, shown by its first test; the values stay out of the message. */
const ownFault = (message: string, facts?: readonly string[]) =>
  new DomainError('internal', message, facts === undefined ? {} : { facts });

const pathsOf = (error: z.ZodError) => error.issues.map((i) => i.path.join('.'));

/**
 * What a refusal gives, made before anything is compared, so that a fact it could not give fails
 * the command at once and not at the first real change.
 */
function told(current: Record<string, unknown>, facts: string[], at: ChangedBy['at']) {
  const time = at == null ? null : new Date(at);
  if (time !== null && Number.isNaN(time.getTime())) {
    throw ownFault('the time of the last change is no time');
  }
  let now: unknown;
  try {
    // As JSON has them: a `Date` as its text.
    now = JSON.parse(
      JSON.stringify(Object.fromEntries(facts.map((name) => [name, current[name] ?? null]))),
    );
  } catch {
    throw ownFault('a fact of the page cannot be sent', facts);
  }
  const change = AsReadChange.safeParse({
    changed: facts,
    by: null,
    at: time === null ? null : time.toISOString(),
    now,
  });
  if (!change.success) throw ownFault('a fact of the page cannot be told', pathsOf(change.error));
  return change.data;
}

/**
 * Refuses a press whose page is no longer true, with a `conflict` that says which facts changed,
 * by whom, when, and how they are now (`details.asRead`, `AsReadChange`). Called on the locked row,
 * before anything is written, so that of two who press at once the second is told.
 *
 * A `seen` that lacks a fact this caller now reads comes from an older page (a role changed, a new
 * version of the app): it is refused with the sentence that asks to refresh.
 */
export async function assertAsRead<D extends Facts>(
  ctx: Pick<CommandContext, 'tx' | 'principal' | 'heldToPage'>,
  { seen, now, dto, by, reason = 'changed_since_read' }: AsReadCheck<D>,
): Promise<void> {
  ctx.heldToPage?.();
  const shown = dto.safeParse(seen);
  if (!shown.success) throw anotherPage(pathsOf(shown.error));
  const current = dto.safeParse(now);
  if (!current.success) {
    throw ownFault('the record does not fit the DTO of its page', pathsOf(current.error));
  }
  const given = (facts: Record<string, unknown>) =>
    Object.keys(facts).filter((name) => facts[name] !== undefined);
  const facts = given(shown.data);
  const missing = given(current.data).filter((name) => !facts.includes(name));
  if (facts.length === 0 || missing.length > 0) throw anotherPage(missing);

  const asRead = told(current.data, facts, by.at);
  // The next press sends what this one is told, so the DTO must take it for the same.
  const next = dto.safeParse(asRead.now);
  if (!next.success || !meansTheSame(next.data, current.data)) {
    throw ownFault('the DTO of the page does not take what it gives', facts);
  }

  const changed = facts.filter((name) => !meansTheSame(shown.data[name], current.data[name]));
  if (changed.length === 0) return;
  throw new DomainError('conflict', `changed since it was read: ${changed.join(', ')}`, {
    reason,
    asRead: { ...asRead, changed, by: await namedChanger(ctx, by.id) } satisfies AsReadChange,
  });
}

/** The facts sent are not those this caller's page has: nothing on it is wrong, it is an old one. */
const anotherPage = (facts: readonly string[]) =>
  new DomainError('conflict', 'the facts sent are not those of the page', {
    reason: 'conflict',
    facts,
  });

/** The changer as the caller may read them, under row security: a person by name, else what it was. */
async function namedChanger(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  id: string | null | undefined,
): Promise<AsReadBy | null> {
  if (id == null) return null;
  if (id === ctx.principal.id) return { kind: 'self' };
  const p = schema.principals;
  const [who] = await ctx.tx
    .select({ kind: p.kind, name: p.displayName })
    .from(p)
    .where(eq(p.id, id))
    .limit(1);
  if (who === undefined) return null;
  if (who.kind === 'user') return { kind: 'person', name: who.name };
  return { kind: who.kind === 'system' ? 'system' : 'assistant' };
}
