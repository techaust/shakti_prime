import {
  AsReadChange,
  DomainError,
  ExpectedUpdatedAtSchema,
  newId,
  type Principal,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assertAsRead, lastChangeOf, markOf, type AsReadCheck } from './as-read';
import type { CommandContext } from './context';

const principal: Principal = {
  id: newId(),
  kind: 'user',
  roleKey: 'accounts',
  entityIds: [1],
  permissions: [],
};
const AT = new Date('2026-12-24T11:20:00.000Z');

/** A context that finds one changer, or nobody, whatever is asked. */
function ctx(found?: { kind: string; name: string }) {
  const rows = { limit: () => Promise.resolve(found === undefined ? [] : [found]) };
  const tx = { select: () => ({ from: () => ({ where: () => rows }) }) };
  return { principal, tx } as unknown as Pick<CommandContext, 'tx' | 'principal'>;
}

async function refusal<D extends z.ZodType<Record<string, unknown>>>(
  check: Omit<AsReadCheck<D>, 'by'> & Partial<Pick<AsReadCheck<D>, 'by'>>,
  context = ctx(),
): Promise<DomainError | undefined> {
  try {
    await assertAsRead(context, { by: { at: AT }, ...check });
  } catch (e) {
    if (e instanceof DomainError) return e;
    throw e;
  }
  return undefined;
}

const One = z.object({ fact: z.unknown() });
const same = async (seen: unknown, now: unknown) =>
  (await refusal({ seen: { fact: seen }, now: { fact: now }, dto: One })) === undefined;

describe('two facts are one by what they mean', () => {
  it.each([
    ['a quantity, however many noughts', '10', '10.000'],
    ['a number and its text', 10.5, '10.50'],
    ['nought, with a sign or without', '-0.00', 0],
    ['a figure beyond what a number holds', '90071992547409931.10', '90071992547409931.1'],
    ['an instant and its text', AT, '2026-12-24T11:20:00.000Z'],
    ['an instant in another zone', '2026-12-24T16:50:00+05:30', AT],
    ['an instant as Postgres writes it', '2026-12-24 11:20:00+00', AT],
    ['a field that is null and one left out', { a: null }, {}],
    ['a list, thing by thing', ['1', { qty: '2.0' }], ['1.00', { qty: 2 }]],
    ['a record, whatever the order of its fields', { a: 1, b: null }, { b: undefined, a: '1.0' }],
  ])('%s', async (_, seen, now) => {
    expect(await same(seen, now)).toBe(true);
    expect(await same(now, seen)).toBe(true);
  });

  it.each([
    ['another quantity', '10', '100'],
    ['a sign', '-5', '5'],
    ['a figure beyond what a number holds', '90071992547409931', '90071992547409932'],
    ['a code that only looks like a number', '007', '7'],
    ['a day and an instant of it', '2026-12-24', '2026-12-24T00:00:00.000Z'],
    ['a millisecond', '2026-12-24T11:20:00.001Z', AT],
    ['nothing and nought', null, 0],
    ['nothing and no words', null, ''],
    ['a list in another order', ['a', 'b'], ['b', 'a']],
    ['a list with one more', ['a'], ['a', null]],
    ['yes and its word', true, 'true'],
    ['words in another case', 'Sitapura', 'sitapura'],
  ])('%s is another', async (_, seen, now) => {
    expect(await same(seen, now)).toBe(false);
    expect(await same(now, seen)).toBe(false);
  });

  it('a list whose order says nothing is put in order by its DTO', async () => {
    const Team = z.object({ people: z.array(z.string()).transform((all) => all.toSorted()) });
    const team = { dto: Team, seen: { people: ['b', 'a'] } };
    expect(await refusal({ ...team, now: { people: ['a', 'b'] } })).toBeUndefined();
    expect(await refusal({ ...team, now: { people: ['a', 'c'] } })).toBeDefined();
  });
});

describe('the refusal', () => {
  const Terms = z.object({
    creditLimit: z.string().nullable(),
    creditDays: z.number().nullable(),
  });
  const seen = { creditLimit: '500000.00', creditDays: 30 };

  it('is a conflict that says what changed, by whom, when, and how all of it is now', async () => {
    const error = await refusal(
      {
        seen,
        now: { creditLimit: '100000.00', creditDays: 30 },
        dto: Terms,
        by: { id: newId(), at: AT },
      },
      ctx({ kind: 'user', name: 'Meera' }),
    );
    expect(error?.code).toBe('conflict');
    expect(error?.details).toEqual({
      reason: 'changed_since_read',
      asRead: {
        changed: ['creditLimit'],
        by: { kind: 'person', name: 'Meera' },
        at: '2026-12-24T11:20:00.000Z',
        now: { creditLimit: '100000.00', creditDays: 30 },
      },
    });
    // The logs hold the names of the facts, never a value.
    expect(error?.message).toBe('changed since it was read: creditLimit');
  });

  it('gives what `seen` can be the next time, however often its DTO runs', async () => {
    const Team = Terms.extend({
      until: z.iso.datetime().nullable(),
      people: z.array(z.string()).transform((all) => all.toSorted()),
    });
    const now = { creditLimit: null, creditDays: 45, until: AT.toISOString(), people: ['b', 'a'] };
    const page = { ...seen, until: null, people: ['a', 'c'] };
    const error = await refusal({ seen: page, now, dto: Team });
    const asRead = AsReadChange.parse(error?.details?.asRead);
    expect(asRead.now).toEqual({ ...now, people: ['a', 'b'] });
    expect(
      await refusal({ seen: asRead.now as z.input<typeof Team>, now, dto: Team }),
    ).toBeUndefined();
  });

  it('names a fact that is gone as nothing', async () => {
    const Until = z.object({ until: z.string().nullable().optional() });
    const error = await refusal({ seen: { until: '2026-12-31' }, now: {}, dto: Until });
    expect(error?.details?.asRead).toMatchObject({ changed: ['until'], now: { until: null } });
  });

  it('takes a sentence of its own', async () => {
    const error = await refusal({
      seen,
      now: { ...seen, creditDays: 1 },
      dto: Terms,
      reason: 'concurrent_change',
    });
    expect(error?.details?.reason).toBe('concurrent_change');
  });

  it.each([
    [
      { kind: 'user', name: 'Meera' },
      { kind: 'person', name: 'Meera' },
    ],
    [{ kind: 'agent', name: 'agent:orchestrator' }, { kind: 'assistant' }],
    [{ kind: 'voice_session', name: 'x' }, { kind: 'assistant' }],
    [{ kind: 'system', name: 'system:workers' }, { kind: 'system' }],
    [undefined, null],
  ])('names a person, and never an assistant or a worker: %o', async (found, by) => {
    const error = await refusal(
      { seen, now: { ...seen, creditDays: 1 }, dto: Terms, by: { id: newId() } },
      ctx(found),
    );
    expect(error?.details?.asRead).toMatchObject({ by, at: null });
  });

  it('knows the reader, and says no name where the page shows none', async () => {
    const now = { ...seen, creditDays: 1 };
    const own = await refusal({ seen, now, dto: Terms, by: { id: principal.id, at: AT } });
    expect(own?.details?.asRead).toMatchObject({ by: { kind: 'self' } });
    const nobody = await refusal({ seen, now, dto: Terms }, ctx({ kind: 'user', name: 'Meera' }));
    expect(nobody?.details?.asRead).toMatchObject({ by: null, at: AT.toISOString() });
  });
});

describe('what the commands that hold a form to its page already send', () => {
  it('the time of the last change alone', async () => {
    // The input has it as text, the row as a `Date`.
    const OfSetting = z.object({ updatedAt: z.union([ExpectedUpdatedAtSchema, z.date()]) });
    const check = { dto: OfSetting, seen: { updatedAt: AT.toISOString() }, by: { at: AT } };
    expect(await refusal({ ...check, now: { updatedAt: AT } })).toBeUndefined();
    const later = new Date(AT.getTime() + 1);
    const error = await refusal({ ...check, now: { updatedAt: later }, reason: 'conflict' });
    expect(error?.details).toMatchObject({
      reason: 'conflict',
      asRead: { changed: ['updatedAt'], now: { updatedAt: later.toISOString() } },
    });
  });

  it('a value beside each one that is set, which may be none', async () => {
    const Settings = z.object({
      cap: z.number().nullable(),
      autonomy: z.record(z.string(), z.string().nullable()),
    });
    const seen = { cap: null, autonomy: { call: 'suggest', message: null } };
    const now = { cap: null, autonomy: { call: 'suggest' } };
    expect(await refusal({ dto: Settings, seen, now })).toBeUndefined();
    const error = await refusal({ dto: Settings, seen, now: { ...now, cap: 5000 } });
    expect(error?.details?.asRead).toMatchObject({ changed: ['cap'] });
  });

  it('a version with the choices of a person, in any order', async () => {
    const Seen = z.object({
      version: z.string(),
      choices: z
        .array(z.object({ id: z.string(), choice: z.string() }))
        .transform((all) => all.toSorted((a, b) => a.id.localeCompare(b.id))),
    });
    const [a, b] = [
      { id: 'a', choice: 'keep' },
      { id: 'b', choice: 'erase' },
    ];
    const seen = { version: 'v', choices: [b, a] };
    expect(
      await refusal({ dto: Seen, seen, now: { version: 'v', choices: [a, b] } }),
    ).toBeUndefined();
    const error = await refusal({
      dto: Seen,
      seen,
      now: { version: 'v', choices: [a, { ...b, choice: 'keep' }] },
    });
    expect(error?.details?.asRead).toMatchObject({ changed: ['choices'] });
  });
});

describe('what a person may not read', () => {
  const Line = z.object({ itemId: z.string(), qty: z.string() });
  const Order = z.object({ lines: z.array(Line) });
  const lines = (rate: string, qty = '10') => ({
    lines: [{ itemId: 'i', qty, rate }],
    margin: rate,
  });

  it('is neither compared, named nor given', async () => {
    expect(await refusal({ seen: lines('100'), now: lines('88'), dto: Order })).toBeUndefined();
    const error = await refusal({ seen: lines('100'), now: lines('88', '60'), dto: Order });
    expect(error?.details?.asRead).toMatchObject({
      changed: ['lines'],
      now: { lines: [{ itemId: 'i', qty: '60' }] },
    });
    expect(JSON.stringify(error?.details)).not.toMatch(/88|100|rate|margin/);
  });

  it('is never told by a guess: what the DTO lacks is dropped, or refused before it is compared', async () => {
    for (const guess of ['88', '100']) {
      const error = await refusal({ seen: lines(guess), now: lines('88'), dto: Order.strict() });
      expect(error?.details).toEqual({ reason: 'conflict', facts: [''] });
    }
  });
});

describe('a `seen` of another page', () => {
  const Order = z.object({ qty: z.string(), unitRate: z.string().optional() });
  const now = { qty: '10', unitRate: '88' };

  it.each([
    ['nothing at all', {}],
    ['only a name the page does not have', { colour: 'red' }],
    ['a page of before a role was given the rates', { qty: '10' }],
    ['a fact sent as nothing', { qty: '10', unitRate: undefined }],
    ['none', undefined],
  ])('%s is told to refresh, never let through', async (_, seen) => {
    // `unitRate` is optional by mistake, as a recipe of one's own might have it.
    const error = await refusal({ seen: seen as typeof now, now, dto: Order });
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'conflict' } });
    expect(error?.details?.asRead).toBeUndefined();
    expect(JSON.stringify([error?.message, error?.details])).not.toContain('88');
  });

  it('is refused where the caller may read none of the facts', async () => {
    const error = await refusal({ seen: {}, now, dto: z.object({}) });
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'conflict' } });
  });
});

describe("a command's own fault is told by its first call, though nothing changed", () => {
  const LetterBefore = z.object({ clause: z.string().transform((c) => `c${c}`) });
  const Tags = z.object({ tags: z.array(z.string()).transform((all) => new Set(all)) });
  const fact = { fact: '88' };
  it.each<[string, AsReadCheck<z.ZodType<Record<string, unknown>>>]>([
    [
      'a record that does not fit the DTO',
      { seen: fact, now: {}, dto: z.object({ fact: z.string() }), by: {} },
    ],
    [
      'a DTO that does not take what it gives',
      { seen: { clause: '1.10' }, now: { clause: '1.10' }, dto: LetterBefore, by: {} },
    ],
    [
      'a set, of which any two would be the same',
      { seen: { tags: ['a', 'b'] }, now: { tags: ['a', 'c'] }, dto: Tags, by: {} },
    ],
    ['a map within a list', { seen: { fact: [new Map()] }, now: { fact: [] }, dto: One, by: {} }],
    [
      'a name that is no fact',
      { seen: { credit_limit: 1 }, now: { credit_limit: 1 }, dto: z.looseObject({}), by: {} },
    ],
    ['a figure that is not JSON', { seen: { fact: 88n }, now: { fact: 88n }, dto: One, by: {} }],
    [
      'a date that its text is not',
      { seen: { fact: AT }, now: { fact: AT }, dto: z.object({ fact: z.date() }), by: {} },
    ],
    ['a time that is none', { seen: fact, now: fact, dto: One, by: { at: 'infinity' } }],
  ])('%s', async (_, check) => {
    const error = await refusal(check);
    expect(error?.code).toBe('internal');
    expect(JSON.stringify([error?.message, error?.details])).not.toContain('88');
  });
});

describe('lastChangeOf', () => {
  const at = (minute: string) => new Date(`2026-12-24T11:${minute}:00Z`);
  const row = (updatedBy: string | null, minute: string) => ({
    createdBy: 'maker',
    createdAt: at('10'),
    updatedBy,
    updatedAt: at(minute),
  });

  it('is the newest of the rows that were read, a line as well as its header', () => {
    const lines = [row('suresh', '50'), row('meera', '30')];
    expect(lastChangeOf([row('meera', '20'), ...lines])).toEqual({ id: 'suresh', at: at('50') });
    expect(lastChangeOf([])).toEqual({});
  });

  it('is the maker of a row that nobody changed since, and nobody where that is not known', () => {
    expect(lastChangeOf([row(null, '10')])).toEqual({ id: 'maker', at: at('10') });
    expect(lastChangeOf([row('meera', '20'), row(null, '55')])).toEqual({ id: null, at: at('55') });
  });

  it('reads the time as Postgres writes it', () => {
    const early = { ...row('a', '20'), updatedAt: '2026-12-24 16:50:00+05:30' };
    const late = { ...row('b', '20'), updatedAt: '2026-12-24 11:21:00+00' };
    expect(lastChangeOf([early, late])).toMatchObject({ id: 'b' });
  });
});

describe('markOf', () => {
  it('is one word for long facts, by their meaning', () => {
    const mark = markOf([{ item: 'a', price: '48000' }]);
    expect(mark).toMatch(/^[\w-]{43}$/);
    expect(markOf([{ price: 48000, item: 'a' }])).toBe(mark);
    expect(markOf([{ item: 'a', price: '4800' }])).not.toBe(mark);
  });
});
