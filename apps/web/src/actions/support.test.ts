import { CancelDispatchInput, DomainError } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(
  (): { principal: { id: string; entityIds: number[] } | undefined; held: boolean } => ({
    principal: undefined,
    held: true,
  }),
);

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('../workers/outbox', () => ({ nudgeOutbox: () => undefined }));
vi.mock('../auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(state.principal),
  currentSession: () => Promise.resolve(undefined),
  currentPrincipalIn: () => Promise.resolve(state.held ? state.principal : undefined),
}));

const { commandOptions, parseInput, readAsHeld, signedIn, signedInIn } = await import('./support');
const { toResult } = await import('./result');

describe('signedInIn', () => {
  it('throws unauthorized when nobody is signed in, as signedIn does', async () => {
    state.principal = undefined;
    await expect(signedInIn(1)).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('throws forbidden for a company the person holds no role in', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    state.held = false;
    await expect(signedInIn(1)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers the person as they act in a company they hold', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    state.held = true;
    await expect(signedInIn(1)).resolves.toMatchObject({ id: 'u1' });
  });
});

describe('readAsHeld', () => {
  const companiesOf = async (rawInput: unknown) => {
    const run = vi.fn((_who: unknown, within: { entityIds?: readonly number[] }) =>
      Promise.resolve(within.entityIds),
    );
    return { answer: await readAsHeld('listWork', rawInput, run), run };
  };

  it('narrows the request to the company its input names, and to none when it names none', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    expect((await companiesOf({ entityId: 2 })).answer).toEqual({ ok: true, data: [2] });
    for (const input of [{}, { entityId: undefined }, undefined, null, 'text']) {
      expect((await companiesOf(input)).answer).toEqual({
        ok: true,
        data: undefined,
        inView: '1,2',
      });
    }
  });

  it('reads nothing for a company that is none, or when nobody is signed in', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    const wrong = await companiesOf({ entityId: 'two' });
    expect(wrong.answer).toMatchObject({ ok: false });
    expect(wrong.run).not.toHaveBeenCalled();
    state.principal = undefined;
    const nobody = await companiesOf({ entityId: 2 });
    expect(nobody.answer).toMatchObject({ ok: false });
    expect(nobody.run).not.toHaveBeenCalled();
  });

  const read = (rawInput: unknown) =>
    readAsHeld('readWork', rawInput, (who, within) =>
      Promise.resolve({ who: who.id, entityIds: within.entityIds }),
    );

  it('acts with the rights of the company its input names, and of the request when it names none', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    state.held = true;
    expect(await read({ entityId: 2 })).toEqual({ ok: true, data: { who: 'u1', entityIds: [2] } });
    state.held = false;
    expect(await read({ entityId: 2 })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await read({})).toEqual({
      ok: true,
      data: { who: 'u1', entityIds: undefined },
      inView: '1,2',
    });
    state.principal = undefined;
    for (const input of [{ entityId: 2 }, {}]) {
      expect(await read(input)).toMatchObject({ ok: false, error: 'unauthorized' });
    }
    state.held = true;
  });
});

describe('what an answer says of the companies in view', () => {
  it('is said of a read, and not of a write, which says itself whose it is', async () => {
    state.principal = { id: 'u1', entityIds: [1, 2] };
    const read = () => signedIn().then(() => 'read');
    const write = () =>
      signedIn().then(() => {
        commandOptions({ client: {} });
        return 'written';
      });
    expect(await toResult('read', read)).toEqual({ ok: true, data: 'read', inView: '1,2' });
    expect(await toResult('write', write)).toEqual({ ok: true, data: 'written' });
    // Two at once do not tell of each other.
    const both = await Promise.all([toResult('read', read), toResult('write', write)]);
    expect(both.map((r) => r.ok && r.inView)).toEqual(['1,2', undefined]);
  });
});

describe('parseInput', () => {
  const input = {
    entityId: 1,
    dispatchId: '018f0000-0000-7000-8000-000000000001',
    reason: 'Made twice',
    seen: { state: 'draft' },
  };
  const refusalOf = (raw: unknown) => {
    try {
      parseInput(CancelDispatchInput, raw);
    } catch (error) {
      return error instanceof DomainError ? { ...error.details, code: error.code } : error;
    }
    return undefined;
  };

  it('asks to refresh a page whose facts have another form, and nothing else', () => {
    expect(refusalOf(input)).toBeUndefined();
    for (const seen of [{}, { state: 'draft', total: '1.00' }, 'draft', null]) {
      expect(refusalOf({ ...input, seen })).toEqual({ code: 'conflict', reason: 'conflict' });
    }
  });

  it('names what was typed wrong, whatever the page showed', () => {
    expect(refusalOf({ ...input, reason: '', seen: {} })).toMatchObject({
      code: 'validation_failed',
      issues: [{ path: 'reason' }, { path: 'seen.state' }],
    });
  });
});
