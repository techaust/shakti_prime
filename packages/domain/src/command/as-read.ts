import { createHash } from 'node:crypto';
import { DomainError, type AsReadBy, type AsReadChange } from '@shakti/contracts';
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
 * A list keeps its order; a DTO whose list has none sorts it.
 * Text that reads as a number counts as one, so a code of that kind (a clause `1.10`) is given a
 * letter before it by its DTO.
 */
function meaningOf(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return `t:${String(value.getTime())}`;
  if (typeof value === 'number' || typeof value === 'bigint') return textMeaning(String(value));
  if (typeof value === 'string') return textMeaning(value);
  if (Array.isArray(value)) return value.map(meaningOf);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, v]) => [key, meaningOf(v)] as const)
        .filter(([, v]) => v !== null),
    );
  }
  return value;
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

/** Who changed the record last, and when. */
export interface ChangedBy {
  /** The row's `updated_by`; left out where the page shows no names. */
  id?: string | null | undefined;
  /** The row's `updated_at`. */
  at?: Date | string | null | undefined;
}

/** A page's DTO: an object of facts. */
type Facts = z.ZodType<Record<string, unknown>>;

export interface AsReadCheck<D extends Facts> {
  /** The facts the page showed, from the input. One the page did not show is left out. */
  seen: NoInfer<z.input<D>>;
  /** The same facts, read again under the lock. */
  now: Record<string, unknown>;
  /**
   * The page's own DTO **for this caller**: what they may read, and nothing else. A plain
   * `z.object` drops the rest from both sides, so it is neither compared, named nor given.
   */
  dto: D;
  by: ChangedBy;
  /** Its sentence under `errors.*`, where `changed_since_read` does not say it. */
  reason?: string;
}

/**
 * Refuses a press whose page is no longer true, with a `conflict` that says which facts changed,
 * by whom, when, and how they are now (`details.asRead`, `AsReadChange`). Called on the locked row,
 * before anything is written, so that of two who press at once the second is told.
 */
export async function assertAsRead<D extends Facts>(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  { seen, now, dto, by, reason = 'changed_since_read' }: AsReadCheck<D>,
): Promise<void> {
  const shown = dto.safeParse(seen);
  if (!shown.success) {
    throw new DomainError('validation_failed', 'the facts sent are not those of the page', {
      issues: shown.error.issues.map((i) => ({
        path: ['seen', ...i.path].join('.'),
        message: i.message,
      })),
    });
  }
  const current = dto.safeParse(now);
  if (!current.success) {
    // The command's own fault; the values stay out of the message.
    throw new DomainError('internal', 'the record does not fit the DTO of its page', {
      facts: current.error.issues.map((i) => i.path.join('.')),
    });
  }
  const facts = Object.keys(shown.data).filter((name) => shown.data[name] !== undefined);
  const changed = facts.filter((name) => !meansTheSame(shown.data[name], current.data[name]));
  if (changed.length === 0) return;

  const asRead: AsReadChange = {
    changed,
    by: await namedChanger(ctx, by.id),
    at: by.at == null ? null : new Date(by.at).toISOString(),
    // As JSON has them: a `Date` as its text.
    now: JSON.parse(
      JSON.stringify(Object.fromEntries(facts.map((name) => [name, current.data[name] ?? null]))),
    ) as AsReadChange['now'],
  };
  throw new DomainError('conflict', `changed since it was read: ${changed.join(', ')}`, {
    reason,
    asRead,
  });
}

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
