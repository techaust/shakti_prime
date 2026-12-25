// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { button, click, mount, settled, unmount } from '../../testing/mount';

// What the two pages of pay send with their press (AGENTS.md §5, "What the page showed"): the
// figures they showed, and once those have changed what is new, or that the page is to be opened
// again. That the commands refuse it is proved on Postgres (`incentives.test.ts`,
// `salary-sheets.test.ts` of `packages/domain`).

const actions = vi.hoisted(() => ({
  confirmIncentiveMonth: vi.fn(),
  cancelIncentive: vi.fn(),
  issueSalarySheet: vi.fn(),
  makeSalarySheetFile: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('../../actions/incentives', () => actions);
vi.mock('../../actions/salary-sheets', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { ConfirmMonth } = await import('./incentive-questions');
const { MakeSheet } = await import('./salary-sheet-questions');

const refusal = (now: Record<string, unknown>) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: { changed: Object.keys(now), by: null, at: null, now },
});
const CHANGED = 'This changed while it was open on your screen';
/** The question loads its dialog when it is first asked. */
const ask = async (name: string) => {
  await click(button(name));
  await settled();
};
const question = () => {
  const found = document.querySelector('[role="alertdialog"], [role="dialog"]');
  if (found === null) throw new Error('no question is open');
  return found;
};
const agree = async (name: string) => {
  await click(button(name, question()));
  await settled();
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(unmount);

describe('Confirm the month', () => {
  it('sends to how many and how much it said, then what is new once that is read', async () => {
    actions.confirmIncentiveMonth.mockResolvedValueOnce(refusal({ people: 1, amount: '2310.00' }));
    actions.confirmIncentiveMonth.mockResolvedValueOnce({ ok: true, data: { released: 1 } });
    await mount(<ConfirmMonth entityId={1} month="2026-11" people={2} amount="5074.00" />);
    await ask('Confirm the month');
    expect(question().textContent).toContain('₹5,074.00 for 2 people is released.');
    await agree('Confirm it');
    const of = { entityId: 1, month: '2026-11' };
    expect(actions.confirmIncentiveMonth.mock.calls[0]?.[0]).toEqual({
      ...of,
      seen: { people: 2, amount: '5074.00' },
    });
    expect(question().textContent).toContain(CHANGED);
    expect(question().textContent).toContain('₹2,310.00 for 1 person is released.');
    // Said once: the refusal's own sentence does not stand under what changed.
    expect(question().textContent.split(CHANGED)).toHaveLength(2);
    await agree('Confirm it');
    expect(actions.confirmIncentiveMonth.mock.calls[1]?.[0]).toEqual({
      ...of,
      seen: { people: 1, amount: '2310.00' },
    });
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('Make the sheet', () => {
  it('sends the figures the check gave, and has the page opened again when they changed', async () => {
    const [read, now] = ['r'.repeat(43), 'n'.repeat(43)];
    actions.issueSalarySheet.mockResolvedValue(refusal({ figures: now }));
    await mount(
      <MakeSheet
        entityId={1}
        month="2026-11"
        seenVersion={0}
        figures={read}
        takes={{ people: 2, incentives: '10.00', claims: '0.00', open: 0 }}
        main
      />,
    );
    await ask('Make the sheet');
    await agree('Make the sheet');
    const of = { entityId: 1, month: '2026-11', seenVersion: 0, seen: { figures: read } };
    expect(actions.issueSalarySheet.mock.calls[0]?.[0]).toEqual(of);
    const words = question().textContent;
    expect(words).toContain('The days or the money of the month');
    expect(words).toContain('Open this page again to read what is new');
    expect(words).not.toContain(now);
    expect(button('Open this page again', question())).toBeDefined();
    // Too much to read here, so nobody agrees to it here: the next press stays held to the page.
    await agree('Make the sheet');
    expect(actions.issueSalarySheet.mock.calls[1]?.[0]).toEqual(of);
  });
});
