import {
  EntityIdSchema,
  StoredRoundStoppedDto,
  StoredKeyStandingSchema,
  StoredRoundCountsSchema,
  type StoredKeyStanding,
  type StoredRoundCounts,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

/** Where the round of a store's files stands. */
export interface StoredRoundState {
  /** The key the round goes on after, with its counts so far; undefined when none is under way. */
  underWay: { resumeKey: string; counts: StoredRoundCounts } | undefined;
  /** When the last whole round that still counts ended; undefined where the first is still to end. */
  lastFinishedAt: Date | undefined;
  /** When this bucket's very first step began; undefined before it. */
  firstStartedAt: Date | undefined;
  /** How many files this round may take in all; undefined when it may delete nothing. */
  mayTake: number | undefined;
  /** The database's clock. */
  now: Date;
  /** The companies whose files a legal hold keeps (`files.legal_hold`), every one under the group's. */
  held: ReadonlySet<number>;
}

/** `jsonb` of a raw query, which arrives parsed or as its text. */
const counts = (value: unknown): StoredRoundCounts =>
  StoredRoundCountsSchema.parse(typeof value === 'string' ? JSON.parse(value) : value);

/** `app.stored_round_state()` (`files.process` across the companies). */
export async function storedRoundState(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
): Promise<StoredRoundState> {
  const [row] = (await ctx.tx.execute(sql`
    select resume_key, counts, last_finished_at, first_started_at, may_take, now, to_json(held)::text as held
      from app.stored_round_state(${bucket}::text)`)) as unknown as {
    resume_key: string | null;
    counts: unknown;
    last_finished_at: Date | string | null;
    first_started_at: Date | string | null;
    may_take: number | null;
    now: Date | string;
    held: string;
  }[];
  if (row === undefined) throw new Error('the state of the round answered no row');
  return {
    underWay:
      row.resume_key === null
        ? undefined
        : { resumeKey: row.resume_key, counts: counts(row.counts) },
    lastFinishedAt: row.last_finished_at === null ? undefined : new Date(row.last_finished_at),
    firstStartedAt: row.first_started_at === null ? undefined : new Date(row.first_started_at),
    mayTake: row.may_take ?? undefined,
    now: new Date(row.now),
    held: new Set(EntityIdSchema.array().parse(JSON.parse(row.held))),
  };
}

/**
 * How each of these keys of a bucket stands with the rows (`app.stored_keys_standing()`,
 * `files.process`), of every company at once: at most `STANDING_KEYS_MAX` keys. An answer that leaves
 * a key out, or names one twice, is no answer: the rows were not read in full, so it throws and
 * nothing is deleted on it.
 */
export async function storedKeysStanding(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
  keys: readonly string[],
): Promise<Map<string, StoredKeyStanding>> {
  const rows = (await ctx.tx.execute(sql`
    select key, standing
      from app.stored_keys_standing(${bucket}::text,
             array(select jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb)))`)) as unknown as {
    key: string;
    standing: string;
  }[];
  const standing = new Map(
    rows.map((row) => [row.key, StoredKeyStandingSchema.parse(row.standing)] as const),
  );
  if (rows.length !== keys.length || keys.some((key) => !standing.has(key))) {
    throw new Error('the rows of the stored files were not read in full');
  }
  return standing;
}

/**
 * The stop of the round that stands, for Admin › Integration health (`app.stored_round_stopped()`,
 * `admin.integrations.write` for all companies); undefined when files are cleared out as usual.
 */
export async function storedRoundStopped(
  ctx: Pick<RequestContext, 'tx'>,
): Promise<StoredRoundStoppedDto | undefined> {
  const [row] = (await ctx.tx.execute(sql`
    select id, cause, stopped_at, files::text, recorded::text
      from app.stored_round_stopped()`)) as unknown as {
    id: string;
    cause: string;
    stopped_at: Date | string;
    files: string | null;
    recorded: string | null;
  }[];
  if (row === undefined) return undefined;
  const count = (value: string | null) => (value === null ? null : Number(value));
  return StoredRoundStoppedDto.parse({
    id: row.id,
    cause: row.cause,
    stoppedAt: new Date(row.stopped_at).toISOString(),
    files: count(row.files),
    recorded: count(row.recorded),
  });
}
