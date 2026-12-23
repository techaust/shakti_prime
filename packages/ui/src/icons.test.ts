import { describe, expect, it } from 'vitest';
import * as table from './icons';

const { ICON_SIZE, ...icons } = table;

/** The areas that share the icon of their main screen, as the table's own rule allows. */
const SHARED: readonly (readonly string[])[] = [['ConvertingIcon', 'SalesIcon']];

describe('the table of icons', () => {
  it('gives each thing a drawing of its own, but for an area and its main screen', () => {
    const names = new Map<unknown, string[]>();
    for (const [name, icon] of Object.entries(icons)) {
      names.set(icon, [...(names.get(icon) ?? []), name]);
    }
    const shared = [...names.values()].filter((group) => group.length > 1);
    expect(shared.map((group) => group.sort())).toEqual(SHARED);
  });

  it('settles the calendars and the two icons of Stock', () => {
    const drawing = (name: keyof typeof icons) => icons[name].displayName;
    expect(drawing('VisitScheduleIcon')).toBe('CalendarRange');
    expect(drawing('AttendanceIcon')).toBe('UserRoundCheck');
    expect(drawing('LeaveIcon')).toBe('TreePalm');
    expect(drawing('StockIcon')).toBe('Boxes');
    expect(drawing('ItemIcon')).toBe('Package');
  });

  it('has two sizes', () => {
    expect(ICON_SIZE).toEqual({ menu: 'size-4.5', inline: 'size-4' });
  });
});
