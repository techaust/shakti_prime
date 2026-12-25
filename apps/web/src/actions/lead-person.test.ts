import { describe, expect, it, vi } from 'vitest';

// "Who asked?" with a number that is none: the lead form's own sentence, at the number's field, and
// nothing sent on (docs/runs/phase7/fu-lead-asker.md, P17).
const execute = vi.hoisted(() => vi.fn(() => Promise.resolve({ notSent: 0 })));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../workers/outbox', () => ({ nudgeOutbox: () => undefined }));
vi.mock('../auth/current-principal', () => ({
  currentPrincipal: () =>
    Promise.resolve({
      id: '01990000-0000-7000-8000-00000000c001',
      entityIds: [1],
      permissions: [],
    }),
  currentPrincipalQuietly: () => Promise.resolve(undefined),
  currentSession: () => Promise.resolve(undefined),
  currentPrincipalIn: () => Promise.resolve(undefined),
}));
vi.mock('@shakti/domain', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  executeCommand: execute,
}));

const { setLeadPerson } = await import('./lead-person');

const said = (phone: string | undefined) =>
  setLeadPerson({
    entityId: 1,
    opportunityId: '01990000-0000-7000-8000-00000000c002',
    person: {
      kind: 'new',
      name: 'Vikas Farmer',
      role: 'family',
      ...(phone === undefined ? {} : { phone }),
    },
    reason: 'He said so on the phone',
    seen: { askedBy: null },
  });

describe('"Who asked?" with a number', () => {
  it.each(['12345', '', 'none'])('says of %j what a number looks like', async (phone) => {
    execute.mockClear();
    expect(await said(phone)).toMatchObject({
      ok: false,
      error: 'phone_invalid',
      field: 'person.phone',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([undefined, '98290 12345', '+91 98290 12345'])('sends %j', async (phone) => {
    execute.mockClear();
    expect(await said(phone)).toMatchObject({ ok: true });
    expect(execute).toHaveBeenCalledOnce();
  });
});
