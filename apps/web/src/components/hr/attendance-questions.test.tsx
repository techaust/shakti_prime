// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { ListPlace } from '../finance/list-place';
import { AcceptDecision } from './attendance-questions';

const actions = vi.hoisted(() => ({
  approveRegularisation: vi.fn(),
  rejectRegularisation: vi.fn(),
  reviewCheckIns: vi.fn(),
}));
vi.mock('../../actions/attendance', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
afterEach(unmount);

const asked = () => {
  const question = document.querySelector('[role="alertdialog"], [role="dialog"]');
  if (question === null) throw new Error('nothing is asked');
  return question;
};

it('says the times of a day that a correction would turn round, and stays open', async () => {
  const held = heldAction<ActionResult<unknown>>();
  actions.approveRegularisation.mockImplementation(held.action);
  await mount(
    <ListPlace label="To decide">
      <AcceptDecision
        row={{
          kind: 'correction',
          id: '01990000-0000-7000-8000-000000000001',
          employeeName: 'Ravi Choudhary',
          day: '2026-11-25',
        }}
        question="Correct the day?"
        detail="Out at 12:00."
      />
    </ListPlace>,
  );
  await click(button('Accept'));
  await settled();
  await click(button('Accept', asked()));
  await held.answer(0, {
    ok: false,
    error: 'regularisation_times_backwards',
    dayTimes: { checkInAt: '2026-11-25T09:30:00.000Z', checkOutAt: '2026-11-25T06:30:00.000Z' },
  });
  await settled();
  expect(asked().textContent).toContain(
    'The day would then start at 15:00 and end at 12:00. Turn it down, and they can ask again ' +
      'with the right times.',
  );
});
