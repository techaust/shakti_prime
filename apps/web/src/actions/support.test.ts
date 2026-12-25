import { CreateSalesOrderInput } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted((): { principal: { id: string } | undefined; held: boolean } => ({
  principal: undefined,
  held: true,
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('../workers/outbox', () => ({ nudgeOutbox: () => undefined }));
vi.mock('../auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(state.principal),
  currentSession: () => Promise.resolve(undefined),
  currentPrincipalIn: () => Promise.resolve(state.held ? state.principal : undefined),
}));

const { parseInput, signedInIn } = await import('./support');

describe('signedInIn', () => {
  it('throws unauthorized when nobody is signed in, as signedIn does', async () => {
    state.principal = undefined;
    await expect(signedInIn(1)).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('throws forbidden for a company the person holds no role in', async () => {
    state.principal = { id: 'u1' };
    state.held = false;
    await expect(signedInIn(1)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers the person as they act in a company they hold', async () => {
    state.principal = { id: 'u1' };
    state.held = true;
    await expect(signedInIn(1)).resolves.toMatchObject({ id: 'u1' });
  });
});

describe('parseInput', () => {
  const press = {
    entityId: 2,
    accountId: '01a2ac33-25db-7131-b32a-762a5e78b087',
    lines: [{ itemId: '01a2ac33-255a-7173-9554-4f89435a5f26', qty: '2' }],
  };
  const answer = (raw: unknown) => {
    try {
      return parseInput(CreateSalesOrderInput, raw);
    } catch (e) {
      return e;
    }
  };

  it('tells a page from before the action asked for what it showed to refresh', () => {
    for (const seen of [{}, { seen: null }, { seen: { grandTotal: 5 } }]) {
      expect(answer({ ...press, ...seen })).toMatchObject({
        code: 'conflict',
        details: { reason: 'conflict' },
      });
    }
    expect(answer({ ...press, seen: { grandTotal: '100.00' } })).toMatchObject(press);
  });

  it('names the box where something typed is wrong, whatever the page showed', () => {
    expect(answer({ ...press, lines: [] })).toMatchObject({ code: 'validation_failed' });
  });
});
