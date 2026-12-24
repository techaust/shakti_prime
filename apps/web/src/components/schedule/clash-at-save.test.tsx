// @vitest-environment jsdom
import type { BoardSlotDto, ScheduleSlotDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { MoveQuestion } from './move-question';
import { ConfirmVisit, MoveTo } from './visit-acts';
import { VisitForm, type VisitTarget } from './visit-form';

// A save may be refused for approved leave that the check before it did not name, because the
// schedule does not hold it yet (`clashAtSave()`). Wherever a visit is saved the person is then
// told, asked why, and goes on with the reason; what they had chosen stays.

const actions = vi.hoisted(() => ({
  checkScheduleVisit: vi.fn(),
  confirmSlot: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  scheduleBoard: vi.fn(),
  suggestScheduleSlots: vi.fn(),
}));
const bookVisit = vi.hoisted(() => vi.fn());
vi.mock('../../actions/schedule', () => ({ ...actions, cancelSlot: vi.fn(), doneSlot: vi.fn() }));
vi.mock('../../actions/visits', () => ({ bookVisit }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: push, refresh: vi.fn() }),
  usePathname: () => '/projects/schedule/new',
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom measures nothing, so nothing is ever told of a new size.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [RAVI, CREW, VISIT, PROJECT] = [id(1), id(2), id(3), id(4)];
const at = (time: string) => new Date(`2099-03-03T${time}:00+05:30`).toISOString();
const REFUSED = { ok: false, error: 'schedule_conflict' } as const;
const WHY = 'She comes back for the day';

const visit: BoardSlotDto = {
  id: VISIT,
  projectId: PROJECT,
  milestoneId: null,
  subsidyStage: 'survey',
  projectNo: 'PRJ/0001',
  stepKey: 'survey',
  stepTitle: null,
  customerName: 'Kamla Devi',
  village: 'Sikar',
  engineerId: RAVI,
  crewId: null,
  startsAt: at('10:30'),
  endsAt: at('11:30'),
  state: 'proposed',
  travelMin: null,
  overrideReason: null,
  conflicts: [],
  lat: null,
  lng: null,
  byAssistant: false,
  byOrchestrator: false,
};
const saved = { ok: true, data: { id: VISIT } as ScheduleSlotDto } as const;
const to = { startsAt: at('14:00'), endsAt: at('15:00') };

const page = () => document.body.textContent;
const reasonBox = (within: ParentNode = document) =>
  within.querySelector<HTMLTextAreaElement>('textarea');
async function type(box: HTMLInputElement | HTMLTextAreaElement | null, words: string) {
  if (box === null) throw new Error('no box to type in');
  const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await acted(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(box, words);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
/** What a command was sent, call by call. */
const sent = (action: { mock: { calls: unknown[][] } }) =>
  action.mock.calls.map(([input]) => input as { overrideReason: string | null });

beforeEach(() => {
  actions.scheduleBoard.mockResolvedValue({ ok: false, error: 'internal' });
  actions.checkScheduleVisit.mockResolvedValue({ ok: true, data: { conflicts: [] } });
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('a question whose save is refused for leave the check did not name', () => {
  const confirm = en.schedule.visit.confirm;
  const { form, drop } = en.schedule;
  const moveProps = { entityId: 1, visit, to: { engineerId: RAVI, crewId: null, ...to } };
  const cases = [
    {
      name: 'to confirm a visit',
      screen: <ConfirmVisit entityId={1} visit={visit} who="Ravi" clashes={undefined} />,
      open: en.schedule.visit.confirmVisit,
      action: actions.confirmSlot,
      go: confirm.submit,
      words: confirm,
    },
    {
      name: 'to move it to the time offered',
      screen: <MoveTo entityId={1} visit={visit} who="Ravi" to={to} />,
      open: 'Move it to 14:00',
      action: actions.moveSlot,
      go: drop.submitMove,
      words: form,
    },
    {
      name: 'after a drop on the board',
      screen: (
        <MoveQuestion
          {...moveProps}
          names={{ [RAVI]: 'Ravi' }}
          crews={{ [CREW]: 'Pumps' }}
          onClose={vi.fn()}
          onMoved={vi.fn()}
          returnFocusTo={() => []}
        />
      ),
      open: undefined,
      action: actions.moveSlot,
      go: drop.submitMove,
      words: form,
    },
  ];

  it.each(cases)('$name: it stays open, asks why, and goes on with the reason', async (c) => {
    const answers = heldAction();
    c.action.mockImplementation(answers.action);
    await mount(c.screen);
    if (c.open !== undefined) await click(button(c.open));
    await settled();
    const question = () => {
      const found = document.querySelector('[role="alertdialog"]');
      if (found === null) throw new Error('the question is not open');
      return found;
    };
    expect(reasonBox(question())).toBeNull();
    await click(button(c.go, question()));
    await answers.answer(0, REFUSED);
    await settled();

    expect(question().textContent).toContain(en.errors.schedule_conflict);
    expect(question().textContent).toContain(c.words.reason);
    // Nothing is sent again without the reason.
    await click(button(c.go, question()));
    expect(question().textContent).toContain(c.words.reasonMissing);
    expect(document.activeElement).toBe(reasonBox(question()));
    expect(c.action).toHaveBeenCalledTimes(1);

    await type(reasonBox(question()), WHY);
    await click(button(c.go, question()));
    await answers.answer(1, saved);
    expect(sent(c.action).map((input) => input.overrideReason)).toEqual([null, WHY]);
  });

  it('any other refusal says its own words and asks no reason', async () => {
    actions.confirmSlot.mockResolvedValue({ ok: false, error: 'forbidden' });
    await mount(<ConfirmVisit entityId={1} visit={visit} who="Ravi" clashes={undefined} />);
    await click(button(en.schedule.visit.confirmVisit));
    await settled();
    await click(button(confirm.submit));
    await settled();
    expect(page()).toContain(en.errors.forbidden);
    expect(reasonBox()).toBeNull();
  });
});

describe('the form that books or moves a visit, refused in the same way', () => {
  const words = en.schedule.form;
  const show = (target: VisitTarget) =>
    mount(
      <VisitForm
        target={target}
        title="Visit"
        description=""
        back={{ href: '/projects/schedule', label: 'Visit schedule' }}
        plan={{ who: `e:${RAVI}`, day: '2099-03-03', start: '14:00', length: 60 }}
        clashes={[]}
        free={[]}
        today="2099-03-01"
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        names={{ [RAVI]: 'Ravi' }}
        customer="Kamla Devi"
        beside={null}
      />,
    );
  const book: VisitTarget = {
    mode: 'book',
    entityId: 1,
    projectId: PROJECT,
    milestoneId: null,
    subsidyStage: 'survey',
  };
  const move: VisitTarget = {
    mode: 'move',
    entityId: 1,
    projectId: PROJECT,
    slotId: VISIT,
    confirmed: false,
  };

  it.each([
    { target: book, press: words.bookIt, action: bookVisit },
    { target: book, press: words.keepTime, action: actions.proposeSlot },
    { target: move, press: words.submitMove, action: actions.moveSlot },
  ])('$press: asks why, keeps the time chosen, and saves with the reason', async (c) => {
    const answers = heldAction();
    c.action.mockImplementation(answers.action);
    await show(c.target);
    await click(button(c.press));
    await answers.answer(0, REFUSED);
    await settled();
    expect(page()).toContain(en.errors.schedule_conflict);
    expect(document.querySelector<HTMLInputElement>('input[type="time"]')?.value).toBe('14:00');

    await click(button(c.press));
    expect(page()).toContain(words.reasonMissing);
    expect(c.action).toHaveBeenCalledTimes(1);

    await type(reasonBox(), WHY);
    await click(button(c.press));
    await answers.answer(1, saved);
    expect(sent(c.action)).toEqual([
      expect.objectContaining({ engineerId: RAVI, ...to, overrideReason: null }),
      expect.objectContaining({ engineerId: RAVI, ...to, overrideReason: WHY }),
    ]);
  });

  it('another time takes the refusal and its box away, and is checked and saved anew', async () => {
    bookVisit.mockResolvedValue(REFUSED);
    await show(book);
    await click(button(words.bookIt));
    await settled();
    expect(reasonBox()).not.toBeNull();
    await type(document.querySelector<HTMLInputElement>('input[type="time"]'), '15:00');
    expect(reasonBox()).toBeNull();
    expect(page()).not.toContain(en.errors.schedule_conflict);
    await click(button(words.bookIt));
    await settled();
    expect(actions.checkScheduleVisit).toHaveBeenCalledTimes(2);
    expect(sent(bookVisit).map((input) => input.overrideReason)).toEqual([null, null]);
  });
});
