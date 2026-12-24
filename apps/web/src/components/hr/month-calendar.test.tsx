// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, press, unmount } from '../../testing/mount';
import { MonthCalendar } from './month-calendar';

// The keyboard in a month (docs/runs/phase7/vs-people.md, finding 12): one stop of the Tab key,
// which is the day the arrow keys last reached.

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));

afterEach(unmount);

const day = (date: string) =>
  document.querySelector<HTMLButtonElement>(`button[data-day="${date}"]`) ??
  document.createElement('button');
const stops = () =>
  [...document.querySelectorAll<HTMLElement>('button[data-day]')]
    .filter((b) => b.tabIndex === 0)
    .map((b) => b.getAttribute('data-day'));

describe('the Tab stop of a month', () => {
  const show = (month: string) =>
    mount(
      <MonthCalendar
        month={month}
        label="Days"
        today="2026-12-24"
        chosen={{ from: '2026-12-24', to: '2026-12-24' }}
        last="2026-12-24"
        onChoose={vi.fn()}
      />,
    );

  it('is the day chosen, and then the day the arrow keys went to', async () => {
    await show('2026-12');
    expect(stops()).toEqual(['2026-12-24']);
    day('2026-12-24').focus();
    await press('ArrowUp');
    await press('ArrowLeft');
    expect(document.activeElement).toBe(day('2026-12-16'));
    expect(stops()).toEqual(['2026-12-16']);
    // A day that may not be chosen is not gone to.
    await press('ArrowDown');
    await press('ArrowDown');
    expect(document.activeElement).toBe(day('2026-12-23'));
    expect(stops()).toEqual(['2026-12-23']);
  });

  it('is the first day of a month with none of them in it', async () => {
    await show('2026-11');
    expect(stops()).toEqual(['2026-11-01']);
  });
});

describe('a day to come', () => {
  it('is pale while it has nothing to say, and read when it is leave', async () => {
    await mount(
      <MonthCalendar
        wide
        month="2026-12"
        label="Days"
        marks={{ '2026-12-28': { tone: 'info', lines: ['Leave'], spoken: 'On leave' } }}
        last="2026-12-24"
        onChoose={vi.fn()}
      />,
    );
    for (const date of ['2026-12-28', '2026-12-30']) expect(day(date).disabled).toBe(true);
    expect(day('2026-12-28').className).not.toContain('disabled:opacity');
    expect(day('2026-12-30').className).toContain('disabled:opacity');
  });
});
