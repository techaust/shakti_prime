import { describe, expect, it } from 'vitest';
import { dailyLimitOf, type AgentLimit } from './spend';

const limit = (agent: string, entityId: number | null, paise: number): AgentLimit => ({
  agent,
  entityId,
  paise,
});

describe('dailyLimitOf', () => {
  it('has no limit to show when no agent has one', () => {
    expect(dailyLimitOf([], [1, 2, 3, 4])).toBeNull();
    expect(dailyLimitOf([limit('a', 2, 100)], [1])).toBeNull();
  });

  it('adds the limits of the companies viewed, and of the agents', () => {
    const limits = [limit('a', 1, 100), limit('a', 2, 200), limit('b', 1, 50)];
    expect(dailyLimitOf(limits, [1])).toBe(150);
    expect(dailyLimitOf(limits, [1, 2])).toBe(350);
  });

  it('holds an agent with a limit in each company to the group’s when that is smaller', () => {
    const limits = [limit('a', 1, 100), limit('a', 2, 200), limit('a', null, 250)];
    expect(dailyLimitOf(limits, [1, 2])).toBe(250);
    expect(dailyLimitOf(limits, [1])).toBe(100);
  });

  it('lets an agent without a limit in some company reach the group’s', () => {
    expect(dailyLimitOf([limit('a', 1, 100), limit('a', null, 250)], [1, 2])).toBe(250);
    expect(dailyLimitOf([limit('a', null, 250)], [1])).toBe(250);
  });

  it('counts a limit of nothing as a limit', () => {
    expect(dailyLimitOf([limit('a', 1, 0)], [1])).toBe(0);
  });
});
