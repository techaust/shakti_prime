import { CursorSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, type SyncCursorState } from './cursor';

const KEY = new Uint8Array(32).fill(7);
const OWNER = { personId: '01990000-0000-7000-8000-000000000a01', entityIds: [2, 1] };
const STATE: SyncCursorState = {
  base: { at: 1_795_000_000_000, membership: 'abcdefghijklmnop', covered: ['rf1', 'pr1', 'pm1'] },
  round: {
    at: 1_795_000_600_000,
    membership: 'ponmlkjihgfedcba',
    position: {
      code: 'pm1',
      changedUs: '1795000000123456',
      id: '01990000-0000-7000-8000-000000000b01',
    },
  },
};

describe('sync cursor', () => {
  it('reads back what it holds, for its owner in either order of companies', () => {
    const cursor = encodeCursor(STATE, OWNER, KEY);
    expect(decodeCursor(cursor, OWNER, KEY)).toEqual(STATE);
    expect(decodeCursor(cursor, { ...OWNER, entityIds: [1, 2] }, KEY)).toEqual(STATE);
    expect(decodeCursor(encodeCursor({}, OWNER, KEY), OWNER, KEY)).toEqual({});
  });

  it("refuses another person's, another set of companies' and another key's cursor", () => {
    const cursor = encodeCursor(STATE, OWNER, KEY);
    expect(
      decodeCursor(cursor, { ...OWNER, personId: '01990000-0000-7000-8000-000000000a02' }, KEY),
    ).toBeUndefined();
    expect(decodeCursor(cursor, { ...OWNER, entityIds: [2] }, KEY)).toBeUndefined();
    expect(decodeCursor(cursor, OWNER, new Uint8Array(32).fill(8))).toBeUndefined();
  });

  it('refuses a cursor edited by hand, cut short or of another shape', () => {
    const cursor = encodeCursor(STATE, OWNER, KEY);
    const [payload, signature] = cursor.split('.');
    const body = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()) as {
      b: string[];
    };
    body.b[0] = '0';
    const edited = `${Buffer.from(JSON.stringify(body)).toString('base64url')}.${signature ?? ''}`;
    expect(decodeCursor(edited, OWNER, KEY)).toBeUndefined();
    expect(decodeCursor(payload ?? '', OWNER, KEY)).toBeUndefined();
    expect(decodeCursor(`${cursor}.x`, OWNER, KEY)).toBeUndefined();
    expect(decodeCursor('not a cursor', OWNER, KEY)).toBeUndefined();
  });

  it('refuses another payload under a signature it did not sign', () => {
    const payload = Buffer.from(JSON.stringify({ v: 2 })).toString('base64url');
    const cursor = encodeCursor({}, OWNER, KEY);
    const signedOther = cursor.replace(/^[^.]+/, payload);
    expect(decodeCursor(signedOther, OWNER, KEY)).toBeUndefined();
  });

  it('stays within the contract with every collection the app will keep', () => {
    const codes = Array.from({ length: 13 }, (_, i) => `c${String.fromCharCode(97 + i)}1`);
    const cursor = encodeCursor(
      {
        ...STATE,
        base: { at: STATE.base?.at ?? 0, membership: 'abcdefghijklmnop', covered: codes },
      },
      OWNER,
      KEY,
    );
    expect(CursorSchema.safeParse(cursor).success).toBe(true);
    expect(cursor).not.toContain(OWNER.personId);
  });
});
