import { CancelSalesOrderInput, DomainError } from '@shakti/contracts';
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
  const input = {
    entityId: 1,
    orderId: '018f0000-0000-7000-8000-000000000001',
    reason: 'Made twice',
    seen: { state: 'draft' },
  };
  const refusalOf = (raw: unknown) => {
    try {
      parseInput(CancelSalesOrderInput, raw);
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
