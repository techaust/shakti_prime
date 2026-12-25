import { describe, expect, it } from 'vitest';
import { daysBetween, difference } from './report-differences';

describe('a figure beside the days before', () => {
  it('says by how much a count moved, and that more is better', () => {
    expect(difference(290, 262, 'count')).toEqual({ went: 'up', by: 28, sense: 'better' });
    expect(difference(4, 9, 'count')).toEqual({ went: 'down', by: 5, sense: 'worse' });
    expect(difference(9, 9, 'count')).toEqual({ went: 'same', by: 0, sense: 'same' });
  });

  it('takes amounts to the paisa', () => {
    expect(difference('2140000.10', '1890000.30', 'money')).toEqual({
      went: 'up',
      by: '249999.80',
      sense: 'better',
    });
    expect(difference('0.10', '0.30', 'money')).toMatchObject({ by: '0.20', went: 'down' });
    expect(difference('5.00', '5', 'money')).toEqual({ went: 'same', by: '0.00', sense: 'same' });
  });

  it('calls fewer days better, and writes them without stray digits', () => {
    expect(difference(2.3, 3.4, 'days')).toEqual({ went: 'down', by: 1.1, sense: 'better' });
    expect(difference(3.4, 2.3, 'days')).toMatchObject({ went: 'up', sense: 'worse' });
  });

  it('has nothing to say where one of the two is not known', () => {
    expect(difference(null, 3, 'days')).toBeNull();
    expect(difference(3, null, 'days')).toBeNull();
    // Nought is a figure, not a gap.
    expect(difference(0, 3, 'count')).toEqual({ went: 'down', by: 3, sense: 'worse' });
  });

  it('counts both ends of a period, over a change of month', () => {
    expect(daysBetween('2026-12-23', '2026-12-23')).toBe(1);
    expect(daysBetween('2026-02-26', '2026-03-01')).toBe(4);
  });
});
