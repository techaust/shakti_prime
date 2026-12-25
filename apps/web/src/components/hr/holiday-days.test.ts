import type { HolidayDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { daysOffLeft } from './holiday-days';

// Whose day off stays when a holiday is removed: what the question before it must not deny.
const day = '2026-11-08';
const on = (entityId: number | null, date = day): HolidayDto => ({
  id: `${String(entityId)}-${date}`,
  entityId,
  date,
  name: 'Diwali',
  updatedAt: '2026-06-01T04:00:00.000Z',
});

describe('whose day off stays when a holiday is removed', () => {
  it("everyone's of the company, when the whole group has that day too", () => {
    const list = [on(null), on(1), on(2)];
    expect(daysOffLeft(list, on(1))).toEqual({ group: true, companyIds: [] });
  });

  it("the companies' that have the group's day on their own list", () => {
    const list = [on(null), on(1), on(3), on(2, '2026-11-09')];
    expect(daysOffLeft(list, on(null))).toEqual({ group: false, companyIds: [1, 3] });
  });

  it("nobody's, when no other holiday covers those people that day", () => {
    const list = [on(1), on(2), on(null, '2026-11-09')];
    expect(daysOffLeft(list, on(1))).toEqual({ group: false, companyIds: [] });
    expect(daysOffLeft([on(null)], on(null))).toEqual({ group: false, companyIds: [] });
  });
});
