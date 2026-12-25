// @vitest-environment jsdom
import type {
  BoardSlotDto,
  CrewListItemDto,
  ScheduleConflictDto,
  ScheduleSlotDto,
  SeenClash,
} from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press as pressKey,
  settled,
  unmount,
} from '../../testing/mount';
import { CrewForm } from './crew-form';
import { MoveQuestion } from './move-question';
import { ConfirmVisit, MoveTo, VisitMore } from './visit-acts';
import { VisitForm, type VisitTarget } from './visit-form';

// A save may be refused for approved leave that the check before it did not name, because the
// schedule does not hold it yet. Wherever a visit or a crew is saved the person is then told who is
// on leave, asked why, and goes on with the reason; what they had chosen stays. A reason typed for
// another clash goes no further than what was shown. A visit or a crew a colleague changed since the
// page was read is told in the same place, and saved only once that was read.

const actions = vi.hoisted(() => ({
  cancelSlot: vi.fn(),
  checkScheduleVisit: vi.fn(),
  confirmSlot: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  saveCrew: vi.fn(),
  scheduleBoard: vi.fn(),
  suggestScheduleSlots: vi.fn(),
  visitBookedCheck: vi.fn(),
  visitCancelCheck: vi.fn(() => Promise.resolve({ ok: true, data: { answer: 'queued' } })),
}));
const bookVisit = vi.hoisted(() => vi.fn());
vi.mock('../../actions/schedule', () => ({ ...actions, doneSlot: vi.fn() }));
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
const [RAVI, CREW, VISIT, PROJECT, MEERA] = [id(1), id(2), id(3), id(4), id(5)];
const at = (time: string) => new Date(`2099-03-03T${time}:00+05:30`).toISOString();
const WHY = 'She comes back for the day';

const clash = (over: Partial<ScheduleConflictDto>): ScheduleConflictDto => ({
  kind: 'unavailable',
  personId: RAVI,
  slotId: null,
  projectNo: null,
  customerName: null,
  unavailabilityId: null,
  unavailabilityKind: null,
  neededMin: null,
  gapMin: null,
  ...over,
});
const LEAVE = clash({ unavailabilityKind: 'leave' });
/** Leave asked for and not decided yet: told, and no reason asked. */
const ASKED = clash({ kind: 'asked_away' });
const ASKED_WORDS = 'Ravi asked to be away on this day, not decided yet.';
const OTHER_VISIT = clash({
  kind: 'double_booking',
  slotId: id(9),
  projectNo: 'PRJ/0002',
  customerName: 'Gita Bai',
});
const refused = (error: string, ...conflicts: ScheduleConflictDto[]) => ({
  ok: false as const,
  error,
  conflicts,
});
const REFUSED = refused('schedule_conflict', LEAVE);
const ON_LEAVE = 'Ravi is on leave at this time.';
const BUSY = 'Ravi already has a visit for Gita Bai at this time.';
/** A clash as it was shown before the reason was sent. */
const shown = (c: ScheduleConflictDto): SeenClash => ({
  kind: c.kind,
  personId: c.personId,
  slotId: c.slotId,
  unavailabilityKind: c.unavailabilityKind,
  neededMin: c.neededMin,
  gapMin: c.gapMin,
});
/** What a colleague changed of the visit since the page was read. */
const changedSince = (now: object, ...changed: string[]) => ({
  ok: false as const,
  error: 'changed_since_read',
  asRead: { changed, by: { kind: 'person', name: 'Asha' }, at: at('09:15'), now },
});
const HEADING = en.common.changed.heading;
const names = { [RAVI]: 'Ravi', [MEERA]: 'Meera' };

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
  action.mock.calls.map(
    ([input]) => input as { overrideReason: string | null; seenClashes: unknown },
  );

beforeEach(() => {
  actions.scheduleBoard.mockResolvedValue({ ok: false, error: 'internal' });
  actions.checkScheduleVisit.mockResolvedValue({ ok: true, data: { conflicts: [] } });
  actions.visitBookedCheck.mockResolvedValue({ ok: true, data: { answer: 'queued' } });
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
      screen: <ConfirmVisit entityId={1} visit={visit} who="Ravi" names={names} conflicts={[]} />,
      open: en.schedule.visit.confirmVisit,
      action: actions.confirmSlot,
      go: confirm.submit,
      words: confirm,
    },
    {
      name: 'to move it to the time offered',
      screen: <MoveTo entityId={1} visit={visit} who="Ravi" names={names} to={to} />,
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
          names={names}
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
    expect(question().textContent).toContain(ON_LEAVE);
    expect(question().textContent).toContain(c.words.reason);
    // Nothing is sent again without the reason.
    await click(button(c.go, question()));
    expect(question().textContent).toContain(c.words.reasonMissing);
    expect(document.activeElement).toBe(reasonBox(question()));
    expect(c.action).toHaveBeenCalledTimes(1);

    await type(reasonBox(question()), WHY);
    await click(button(c.go, question()));
    await answers.answer(1, saved);
    expect(sent(c.action)).toEqual([
      expect.objectContaining({ overrideReason: null, seenClashes: [] }),
      expect.objectContaining({ overrideReason: WHY, seenClashes: [shown(LEAVE)] }),
    ]);
  });

  it('a reason given for another clash does not carry the visit over leave found when it is saved', async () => {
    actions.confirmSlot
      .mockResolvedValueOnce(refused('schedule_conflict_unseen', OTHER_VISIT, LEAVE))
      .mockResolvedValueOnce(saved);
    await mount(
      <ConfirmVisit
        entityId={1}
        visit={visit}
        who="Ravi"
        names={names}
        conflicts={[OTHER_VISIT]}
      />,
    );
    await click(button(en.schedule.visit.confirmVisit));
    await settled();
    expect(page()).toContain(BUSY);
    await type(reasonBox(), WHY);
    await click(button(confirm.submit));
    await settled();
    expect(page()).toContain(BUSY);
    expect(page()).toContain(`New: ${ON_LEAVE}`);
    expect(page()).not.toContain(`New: ${BUSY}`);
    expect(page()).toContain(en.errors.schedule_conflict_unseen);
    expect(reasonBox()?.value).toBe(WHY);
    await click(button(confirm.submit));
    await settled();
    expect(sent(actions.confirmSlot)).toEqual([
      expect.objectContaining({ overrideReason: WHY, seenClashes: [shown(OTHER_VISIT)] }),
      expect.objectContaining({
        overrideReason: WHY,
        seenClashes: [shown(OTHER_VISIT), shown(LEAVE)],
      }),
    ]);
  });

  it('leave only asked for is named, asks no reason, and the next press keeps the time', async () => {
    actions.confirmSlot
      .mockResolvedValueOnce(refused('schedule_asked_away', ASKED))
      .mockResolvedValueOnce(saved);
    await mount(
      <ConfirmVisit entityId={1} visit={visit} who="Ravi" names={names} conflicts={[]} />,
    );
    await click(button(en.schedule.visit.confirmVisit));
    await settled();
    await click(button(confirm.submit));
    await settled();
    expect(page()).toContain(ASKED_WORDS);
    expect(reasonBox()).toBeNull();
    await click(button(confirm.submit));
    await settled();
    expect(sent(actions.confirmSlot)).toEqual([
      expect.objectContaining({ overrideReason: null, seenClashes: [] }),
      expect.objectContaining({ overrideReason: null, seenClashes: [shown(ASKED)] }),
    ]);
  });

  it('any other refusal says its own words and asks no reason', async () => {
    actions.confirmSlot.mockResolvedValue({ ok: false, error: 'forbidden' });
    await mount(
      <ConfirmVisit entityId={1} visit={visit} who="Ravi" names={names} conflicts={[]} />,
    );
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
        holidays={[]}
        today="2099-03-01"
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        names={names}
        beside={null}
      />,
    );
  const book: VisitTarget = {
    mode: 'book',
    entityId: 1,
    projectId: PROJECT,
    milestoneId: null,
    subsidyStage: 'survey',
    visits: [],
  };
  const move: VisitTarget = {
    mode: 'move',
    entityId: 1,
    projectId: PROJECT,
    slotId: VISIT,
    visit: { ...to, engineerId: RAVI, crewId: null, state: 'proposed' },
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
    expect(page()).toContain(ON_LEAVE);
    expect(document.querySelector<HTMLInputElement>('input[type="time"]')?.value).toBe('14:00');

    await click(button(c.press));
    expect(page()).toContain(words.reasonMissing);
    expect(c.action).toHaveBeenCalledTimes(1);

    await type(reasonBox(), WHY);
    await click(button(c.press));
    await answers.answer(1, saved);
    expect(sent(c.action)).toEqual([
      expect.objectContaining({ engineerId: RAVI, ...to, overrideReason: null, seenClashes: [] }),
      expect.objectContaining({
        engineerId: RAVI,
        ...to,
        overrideReason: WHY,
        seenClashes: [shown(LEAVE)],
      }),
    ]);
  });

  it('with a reason typed for another clash: the leave is named and asked about before it is saved', async () => {
    actions.checkScheduleVisit.mockResolvedValue({ ok: true, data: { conflicts: [OTHER_VISIT] } });
    actions.moveSlot
      .mockResolvedValueOnce(refused('schedule_conflict_unseen', OTHER_VISIT, LEAVE))
      .mockResolvedValueOnce(saved);
    await show(move);
    await click(button(words.submitMove));
    await settled();
    expect(page()).toContain(BUSY);
    expect(page()).not.toContain(ON_LEAVE);
    await type(reasonBox(), WHY);
    await click(button(words.submitMove));
    await settled();
    expect(page()).toContain(ON_LEAVE);
    expect(page()).toContain(en.errors.schedule_conflict_unseen);
    await click(button(words.submitMove));
    await settled();
    expect(sent(actions.moveSlot)).toEqual([
      expect.objectContaining({ overrideReason: WHY, seenClashes: [shown(OTHER_VISIT)] }),
      expect.objectContaining({
        overrideReason: WHY,
        seenClashes: [shown(OTHER_VISIT), shown(LEAVE)],
      }),
    ]);
  });

  it.each([
    { target: book, press: words.bookIt, action: bookVisit },
    { target: book, press: words.keepTime, action: actions.proposeSlot },
    { target: move, press: words.submitMove, action: actions.moveSlot },
  ])('$press: names leave only asked for once, and saves at the next press', async (c) => {
    actions.checkScheduleVisit.mockResolvedValue({ ok: true, data: { conflicts: [ASKED] } });
    c.action.mockResolvedValue(saved);
    await show(c.target);
    await click(button(c.press));
    await settled();
    expect(c.action).not.toHaveBeenCalled();
    expect(page()).toContain(en.schedule.conflicts.askedTitle);
    expect(page()).toContain(ASKED_WORDS);
    // Nothing clashes, so nothing says that it does.
    expect(page()).not.toMatch(/clash/i);
    expect(reasonBox()).toBeNull();
    await click(button(c.press));
    await settled();
    expect(sent(c.action)).toEqual([
      expect.objectContaining({ overrideReason: null, seenClashes: [shown(ASKED)] }),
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

describe('the free times of a booking', () => {
  const words = en.schedule.form;
  const free = Array.from({ length: 5 }, (_, i) => ({
    engineerId: RAVI,
    startsAt: `2099-03-0${String(i + 2)}T04:00:00.000Z`,
    endsAt: `2099-03-0${String(i + 2)}T05:00:00.000Z`,
    travelMin: null,
  }));
  const target: VisitTarget = {
    mode: 'book',
    entityId: 1,
    projectId: PROJECT,
    milestoneId: null,
    subsidyStage: 'survey',
    visits: [],
  };
  const radios = () => document.querySelectorAll<HTMLInputElement>('input[name="visit-time"]');

  it('are three at first, then all of them, then those a week later; the choice stays', async () => {
    actions.suggestScheduleSlots.mockResolvedValue({
      ok: true,
      data: { suggestions: free, holidays: [] },
    });
    await mount(
      <VisitForm
        target={target}
        title="Visit"
        description=""
        back={{ href: '/projects/schedule', label: 'Visit schedule' }}
        plan={undefined}
        clashes={[]}
        free={free}
        holidays={[{ day: '2099-03-02', name: 'Holi' }]}
        today="2099-03-01"
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        names={{ [RAVI]: 'Ravi' }}
        beside={null}
      />,
    );
    // The day of the first of them is a public holiday, which refuses nothing.
    expect(page()).toContain('The first visit of the day. Public holiday: Holi');
    expect(page().split('Public holiday')).toHaveLength(2);
    // The last of them is always the way to another time.
    expect(radios()).toHaveLength(4);
    const third = radios()[2];
    if (third === undefined) throw new Error('no third time');
    await click(third);
    await click(button(words.moreFree));
    expect(radios()).toHaveLength(6);
    expect(radios()[2]?.checked).toBe(true);
    expect(actions.suggestScheduleSlots).not.toHaveBeenCalled();
    await click(button(words.weekLater));
    await settled();
    expect(sent(actions.suggestScheduleSlots)).toEqual([
      expect.objectContaining({ firstDay: '2099-03-08', durationMin: 60 }),
    ]);
    // The new times start as the first ones did, with the first of them chosen.
    expect(radios()).toHaveLength(4);
    expect(radios()[0]?.checked).toBe(true);
  });
});

/** More, then one of its lines, by the keyboard: jsdom has no pointer to press with. */
async function choose(line: string): Promise<void> {
  document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
  await pressKey('Enter');
  await settled();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (found) => found.textContent === line,
  );
  if (item === undefined) throw new Error(`no ${line}`);
  await click(item);
  await settled();
}

/** A crew as its page reads it. */
const crewOf = (
  members: CrewListItemDto['members'],
  over: Partial<CrewListItemDto> = {},
): CrewListItemDto => ({
  id: CREW,
  entityId: 1,
  name: 'Pumps',
  leadId: members[0]?.id ?? '',
  memberIds: members.map((one) => one.id),
  members: [...members],
  visitsToCome: 0,
  archivedAt: null,
  nextVisit: null,
  ...over,
});
const [THE_RAVI, THE_MEERA] = [
  { id: RAVI, name: 'Ravi', standing: 'goes' as const },
  { id: MEERA, name: 'Meera', standing: 'goes' as const },
];
const pumps = crewOf([THE_RAVI, THE_MEERA]);
const showCrew = (crew: CrewListItemDto, people: readonly { id: string; name: string }[]) =>
  mount(
    <CrewForm
      entityId={1}
      crew={crew}
      people={people}
      back={{ href: '/projects/schedule', label: 'Visit schedule' }}
    />,
  );

describe('a visit a colleague changed since the page was read', () => {
  const words = en.schedule;
  const asked = () => {
    const found = document.querySelector('[role="alertdialog"]');
    if (found === null) throw new Error('the question is not open');
    return found;
  };

  it('is not confirmed at an hour nobody was shown; the new hour is, once it was read', async () => {
    const later = { startsAt: at('16:00'), endsAt: at('17:00') };
    actions.confirmSlot
      .mockResolvedValueOnce(
        changedSince({ ...later, engineerId: RAVI, crewId: null }, 'startsAt', 'endsAt'),
      )
      .mockResolvedValueOnce(saved);
    await mount(
      <ConfirmVisit entityId={1} visit={visit} who="Ravi" names={names} conflicts={[]} />,
    );
    await click(button(words.visit.confirmVisit));
    await settled();
    expect(asked().textContent).toContain('10:30 to 11:30');
    await click(button(words.visit.confirm.submit, asked()));
    await settled();
    expect(asked().textContent).toContain(HEADING);
    expect(asked().textContent).toContain('03-03-2099 10:30');
    expect(asked().textContent).toContain('03-03-2099 16:00');
    expect(asked().textContent).toContain('16:00 to 17:00');
    await click(button(words.visit.confirm.submit, asked()));
    await settled();
    const seen = { startsAt: visit.startsAt, endsAt: visit.endsAt, engineerId: RAVI, crewId: null };
    expect(sent(actions.confirmSlot)).toEqual([
      expect.objectContaining({ seen }),
      expect.objectContaining({ seen: { ...seen, ...later } }),
    ]);
  });

  it('its questions name nobody once a colleague gave it to somebody else', async () => {
    const given = { startsAt: visit.startsAt, endsAt: visit.endsAt, crewId: null };
    const now = changedSince({ ...given, engineerId: MEERA }, 'engineerId');
    actions.confirmSlot.mockResolvedValue(now);
    actions.cancelSlot.mockResolvedValue(now);
    await mount(
      <ConfirmVisit entityId={1} visit={visit} who="Ravi" names={names} conflicts={[]} />,
    );
    await click(button(words.visit.confirmVisit));
    await settled();
    expect(asked().textContent).toContain('Ravi goes on');
    await click(button(words.visit.confirm.submit, asked()));
    await settled();
    expect(asked().textContent).toContain(HEADING);
    expect(asked().textContent).not.toContain('Ravi');
    await unmount();

    await mount(
      <VisitMore
        entityId={1}
        visit={{ ...visit, state: 'confirmed' }}
        who="Ravi"
        move={false}
        cancel
      />,
    );
    await choose(words.visit.cancelVisit);
    expect(asked().textContent).toContain('Ravi is told in the app.');
    await type(reasonBox(asked()), WHY);
    await click(button(words.visit.cancel.submit, asked()));
    await settled();
    expect(asked().textContent).toContain(HEADING);
    expect(asked().textContent).not.toContain('Ravi');
  });

  it('is not moved over another hour a colleague gave it, and what was typed stays', async () => {
    const now = { startsAt: at('16:00'), endsAt: at('17:00') };
    actions.moveSlot
      .mockResolvedValueOnce(changedSince(now, 'startsAt', 'endsAt'))
      .mockResolvedValueOnce(saved);
    const read = { startsAt: visit.startsAt, endsAt: visit.endsAt };
    await mount(
      <VisitForm
        target={{
          mode: 'move',
          entityId: 1,
          projectId: PROJECT,
          slotId: VISIT,
          visit: { ...read, engineerId: RAVI, crewId: null, state: 'proposed' },
        }}
        title="Visit"
        description=""
        back={{ href: '/projects/schedule', label: 'Visit schedule' }}
        plan={{ who: `e:${RAVI}`, day: '2099-03-03', start: '14:00', length: 60 }}
        clashes={[]}
        free={[]}
        holidays={[]}
        today="2099-03-01"
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        names={names}
        beside={null}
      />,
    );
    await click(button(words.form.submitMove));
    await settled();
    expect(page()).toContain(HEADING);
    expect(page()).toContain('03-03-2099 16:00');
    expect(document.querySelector<HTMLInputElement>('input[type="time"]')?.value).toBe('14:00');
    await click(button(words.form.submitMove));
    await settled();
    const who = { engineerId: RAVI, crewId: null, state: 'proposed' };
    expect(sent(actions.moveSlot)).toEqual([
      expect.objectContaining({ ...to, seen: { ...read, ...who } }),
      expect.objectContaining({ ...to, seen: { ...now, ...who } }),
    ]);
  });

  it('is not booked a second time for a step a colleague booked meanwhile', async () => {
    const other = { id: id(20), startsAt: at('10:00'), engineerId: MEERA, crewId: null };
    bookVisit
      .mockResolvedValueOnce(changedSince({ visits: [other] }, 'visits'))
      .mockResolvedValueOnce(saved);
    await mount(
      <VisitForm
        target={{
          mode: 'book',
          entityId: 1,
          projectId: PROJECT,
          milestoneId: null,
          subsidyStage: 'survey',
          visits: [],
        }}
        title="Visit"
        description=""
        back={{ href: '/projects/schedule', label: 'Visit schedule' }}
        plan={{ who: `e:${RAVI}`, day: '2099-03-03', start: '14:00', length: 60 }}
        clashes={[]}
        free={[]}
        holidays={[]}
        today="2099-03-01"
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        names={names}
        beside={null}
      />,
    );
    await click(button(words.form.bookIt));
    await settled();
    expect(page()).toContain(HEADING);
    expect(page()).toContain(words.read.visits);
    expect(page()).toContain(words.read.none);
    expect(page()).toContain('03-03-2099 10:00, Meera');
    await click(button(words.form.bookIt));
    await settled();
    expect(sent(bookVisit)).toEqual([
      expect.objectContaining({ seen: { visits: [] } }),
      expect.objectContaining({ seen: { visits: [other] } }),
    ]);
  });
});

describe('a crew somebody of has left the company', () => {
  const words = en.schedule.crews;
  const LEFT = { id: RAVI, name: 'Ravi', standing: 'left' as const };
  const WAITS = { id: RAVI, name: 'Ravi', standing: 'no_sign_in' as const };
  const archive = () => choose(words.archive);

  it('is saved without them, and says so before', async () => {
    actions.saveCrew.mockResolvedValue({ ok: true, data: {} });
    await showCrew(crewOf([THE_MEERA, LEFT]), [{ id: MEERA, name: 'Meera' }]);
    expect(page()).toContain(
      'Ravi cannot go on visits here any more, and is taken off when you save.',
    );
    await click(button(words.save));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({
        leadId: MEERA,
        memberIds: [MEERA],
        seen: { name: 'Pumps', leadId: MEERA, memberIds: [RAVI, MEERA], archived: false },
      }),
    ]);
  });

  it('a member who cannot sign in yet stays in it, marked, until taken off', async () => {
    actions.saveCrew.mockResolvedValue({ ok: true, data: {} });
    await showCrew(crewOf([THE_MEERA, WAITS]), [{ id: MEERA, name: 'Meera' }]);
    expect(page()).toContain('RaviCannot sign in yet');
    expect(page()).not.toContain('cannot go on visits here');
    // Nobody makes them the lead meanwhile.
    expect(document.querySelector('#crew-lead')?.textContent).not.toContain('Ravi');
    await click(button(words.save));
    await settled();
    const box = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1];
    if (box === undefined) throw new Error('no box to take them off');
    await click(box);
    await click(button(words.save));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({ leadId: MEERA, memberIds: [MEERA, RAVI] }),
      expect.objectContaining({ leadId: MEERA, memberIds: [MEERA] }),
    ]);
  });

  it('nor is another lead asked for while the one it has cannot sign in yet', async () => {
    actions.saveCrew.mockResolvedValue({ ok: true, data: {} });
    await showCrew(crewOf([WAITS, THE_MEERA]), [{ id: MEERA, name: 'Meera' }]);
    expect(document.querySelector('#crew-lead')?.textContent).toContain('Ravi, cannot sign in yet');
    expect(page()).toContain(words.leadAlwaysNoSignIn);
    await click(button(words.save));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({ leadId: RAVI, memberIds: [RAVI, MEERA] }),
    ]);
  });

  it('asks who leads it now when they led it', async () => {
    await showCrew(crewOf([LEFT, THE_MEERA]), [{ id: MEERA, name: 'Meera' }]);
    await click(button(words.save));
    expect(page()).toContain('Ravi led the crew and cannot go on visits here any more.');
    expect(actions.saveCrew).not.toHaveBeenCalled();
  });

  it('is archived as it is, once it has no visit to come', async () => {
    actions.saveCrew.mockResolvedValue({ ok: true, data: {} });
    await showCrew(crewOf([LEFT, THE_MEERA]), [{ id: MEERA, name: 'Meera' }]);
    await archive();
    await click(button(words.archiveAsk.submit));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({ archived: true, leadId: RAVI, memberIds: [RAVI, MEERA] }),
    ]);
  });

  it('is not archived while it has visits to come: they are counted and led to', async () => {
    const nextVisit = {
      id: VISIT,
      state: 'confirmed' as const,
      projectNo: 'PRJ/0001',
      startsAt: visit.startsAt,
      endsAt: visit.endsAt,
      customerName: null,
      village: null,
    };
    await showCrew({ ...pumps, visitsToCome: 3, nextVisit }, [THE_RAVI, THE_MEERA]);
    await archive();
    expect(page()).toContain('3 visits of this crew are still to come.');
    await click(button(words.archiveAsk.seeVisits));
    expect(actions.saveCrew).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/tab=week.*day=2099-03-03.*who=crews/));
  });
});

describe('somebody added to a crew who is on leave when it has a visit', () => {
  it('who only asked for leave is named, and the next press saves the crew with no reason', async () => {
    const words = en.schedule.crews;
    const asked = { ...ASKED, personId: MEERA };
    actions.saveCrew
      .mockResolvedValueOnce(refused('schedule_asked_away', asked))
      .mockResolvedValueOnce({ ok: true, data: {} });
    await showCrew(pumps, [THE_RAVI, THE_MEERA]);
    await click(button(words.save));
    await settled();
    expect(page()).toContain('Meera asked to be away when the crew has a visit, not decided yet.');
    expect(page()).not.toMatch(/clash/i);
    expect(reasonBox()).toBeNull();
    await click(button(words.save));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({ overrideReason: null, seenClashes: [] }),
      expect.objectContaining({ overrideReason: null, seenClashes: [shown(asked)] }),
    ]);
  });

  it('is named, once for all the visits the leave meets, and asked about again', async () => {
    const words = en.schedule.crews;
    const leave = { ...LEAVE, personId: MEERA };
    actions.saveCrew
      .mockResolvedValueOnce(refused('crew_schedule_conflict', OTHER_VISIT))
      .mockResolvedValueOnce(refused('crew_schedule_conflict_unseen', OTHER_VISIT, leave, leave))
      .mockResolvedValueOnce({ ok: true, data: {} });
    await showCrew(pumps, [THE_RAVI, THE_MEERA]);
    await click(button(words.save));
    await settled();
    expect(page()).toContain('Ravi already has a visit for Gita Bai when the crew has one.');
    await type(reasonBox(), WHY);
    await click(button(words.save));
    await settled();
    // What is new leads, and says so.
    expect(page().split('New: Meera is on leave when the crew has a visit.')).toHaveLength(2);
    expect(page()).not.toContain('New: Ravi');
    expect(page()).toContain('2 clashes with visits of the crew');
    expect(page()).toContain(en.errors.crew_schedule_conflict_unseen);
    await click(button(words.save));
    await settled();
    expect(sent(actions.saveCrew)).toEqual([
      expect.objectContaining({ overrideReason: null, seenClashes: [] }),
      expect.objectContaining({ overrideReason: WHY, seenClashes: [shown(OTHER_VISIT)] }),
      expect.objectContaining({
        overrideReason: WHY,
        seenClashes: [shown(OTHER_VISIT), shown(leave)],
      }),
    ]);
  });
});
