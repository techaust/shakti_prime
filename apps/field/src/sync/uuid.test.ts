import { IdSchema } from '@shakti/contracts';
import { uuidv7 } from './uuid';

describe('ids made on the phone', () => {
  it('are UUIDv7s with the time first, so they sort by when they were made', () => {
    const at = Date.parse('2026-11-28T06:00:00.000Z');
    const first = uuidv7(at);
    const second = uuidv7(at + 1);
    expect(IdSchema.safeParse(first).success).toBe(true);
    expect(first < second).toBe(true);
    expect(Number.parseInt(first.replaceAll('-', '').slice(0, 12), 16)).toBe(at);
    expect(new Set(Array.from({ length: 200 }, () => uuidv7(at))).size).toBe(200);
  });
});
