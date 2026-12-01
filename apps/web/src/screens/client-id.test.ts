import { IdSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { clientId } from './client-id';

describe('clientId', () => {
  it('makes a UUIDv7 the contracts take, ordered by time', () => {
    const first = clientId(1_795_000_000_000);
    const later = clientId(1_795_000_000_001);
    expect(IdSchema.safeParse(first).success).toBe(true);
    expect(first < later).toBe(true);
    expect(clientId(5, () => new Uint8Array(16))).toBe('00000000-0005-7000-8000-000000000000');
  });
});
