import { describe, expect, it } from 'vitest';
import { ActivityTypeSchema } from '../crm/enums';
import { ListTimelineInput, TIMELINE_KINDS } from './customer';

describe('TIMELINE_KINDS', () => {
  it('holds each type of row in one kind, so no row is out of reach of the filter', () => {
    const held = Object.values(TIMELINE_KINDS).flat();
    expect([...held].sort()).toEqual([...ActivityTypeSchema.options].sort());
  });

  it('is what the history may be asked for', () => {
    const input = { entityId: 1, accountId: '01990000-0000-7000-8000-000000000001' };
    expect(ListTimelineInput.safeParse({ ...input, kind: 'calls' }).success).toBe(true);
    expect(ListTimelineInput.safeParse({ ...input, kind: 'call_logged' }).success).toBe(false);
  });
});
