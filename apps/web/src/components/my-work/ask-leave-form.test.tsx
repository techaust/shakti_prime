// @vitest-environment jsdom
import type { LeavePreviewDto } from '@shakti/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { AskLeaveForm } from './ask-leave-form';

// Ask for leave says before it is sent that the days hold leave already
// (docs/runs/phase7/vs-people.md, finding 10), and shows why it was refused.

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);
const actions = vi.hoisted(() => ({ readLeavePreview: vi.fn(), requestLeave: vi.fn() }));
vi.mock('../../actions/hr', () => actions);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/my-work/leave/new',
}));

const free: LeavePreviewDto = { days: 1, balance: 4, leftAfter: 3, waitingDays: 0, overlaps: null };
const answer = (change: Partial<LeavePreviewDto> = {}) => {
  actions.readLeavePreview.mockResolvedValue({ ok: true, data: { ...free, ...change } });
};
const text = () => document.body.textContent;
/** Chooses a day of the calendar, and lets the days be counted. */
async function choose(day: string): Promise<void> {
  await click(document.querySelector<HTMLElement>(`[data-day="${day}"]`) ?? document.body);
  await acted(() => {
    vi.advanceTimersByTime(300);
  });
  vi.useRealTimers();
  await settled();
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await mount(
    <AskLeaveForm
      today="2026-12-24"
      first="2026-11-01"
      last="2027-06-30"
      records={[
        {
          employeeId: 'e',
          company: 'Shakti Supreme',
          kinds: [{ id: 'k', name: 'Casual leave' }],
          balances: [{ leaveTypeId: 'k', leaveTypeName: 'Casual leave', days: 4 }],
          daysOff: [],
          goesTo: ['Asha Rao'],
        },
      ]}
    />,
  );
});
afterEach(async () => {
  vi.useRealTimers();
  await unmount();
  vi.restoreAllMocks();
});

it.each([
  ['approved', 'You already have approved leave on some of these days: Mon 28-12-2026 to Tue 29'],
  ['requested', 'You already asked for leave on some of these days: Mon 28-12-2026 to Tue 29'],
] as const)('says which %s leave has the days, and sends nothing', async (state, said) => {
  answer({ overlaps: { fromDate: '2026-12-28', toDate: '2026-12-29', state } });
  await choose('2026-12-29');
  expect(text()).toContain(said);
  expect(text()).not.toContain('then remain');
  await click(button('Ask for 1 day'));
  expect(actions.requestLeave).not.toHaveBeenCalled();
});

it('asks for days that are free, and brings a refusal into sight', async () => {
  answer();
  actions.requestLeave.mockResolvedValue({ ok: false, error: 'concurrent_change' });
  await choose('2026-12-29');
  expect(text()).toContain('3 days of your 4 days of Casual leave then remain.');
  const seen: string[] = [];
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    seen.push(this.textContent);
  });
  await click(button('Ask for 1 day'));
  await settled();
  expect(actions.requestLeave).toHaveBeenCalledOnce();
  expect(seen).toEqual([en.errors.concurrent_change]);
});
