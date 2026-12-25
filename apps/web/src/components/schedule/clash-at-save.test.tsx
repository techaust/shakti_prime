// @vitest-environment jsdom
import type { BoardSlotDto, ScheduleConflictDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { CrewsPanel } from './crews-panel';
import { SlotDialog } from './slot-dialog';
import { VisitForm } from './visit-form';

// The save alone finds approved leave the schedule does not hold yet, since the check before it
// names nobody's leave (docs/03-roadmap-appendix/phase5.md §6.4). Each form then says who is on
// leave, asks for a reason, and sends which time away it showed; a reason typed for another clash
// goes no further than what was shown.

const actions = vi.hoisted(() => ({
  cancelSlot: vi.fn(),
  checkScheduleVisit: vi.fn(),
  confirmSlot: vi.fn(),
  doneSlot: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  saveCrew: vi.fn(),
  suggestScheduleSlots: vi.fn(),
  visitContact: vi.fn(),
  bookVisit: vi.fn(),
}));
vi.mock('../../actions/schedule', () => actions);
vi.mock('../../actions/visits', () => ({ bookVisit: actions.bookVisit }));

const id = (n: number) => `01990000-0000-7000-8000-00000000d5${String(n).padStart(2, '0')}`;
const RAVI = id(1);
const MEERA = id(2);
const nameOf = (person: string) => (person === RAVI ? 'Ravi' : 'Meera');
const at = (ist: string) => new Date(`${ist}:00+05:30`).toISOString();

const clash = (over: Partial<ScheduleConflictDto>): ScheduleConflictDto => ({
  kind: 'unavailable',
  personId: RAVI,
  slotId: null,
  projectNo: null,
  unavailabilityId: null,
  unavailabilityKind: null,
  neededMin: null,
  gapMin: null,
  ...over,
});
const LEAVE = clash({ unavailabilityKind: 'leave' });
const VISIT = clash({ kind: 'double_booking', slotId: id(9), projectNo: 'PRJ/0002' });

const refused = (error: string, conflicts: ScheduleConflictDto[]) => ({
  ok: false,
  error,
  conflicts,
});
const SEEN = [{ personId: RAVI, kind: 'leave' }];

const slot: BoardSlotDto = {
  id: id(3),
  projectId: id(4),
  milestoneId: id(5),
  subsidyStage: null,
  projectNo: 'PRJ/0001',
  stepKey: 'survey',
  stepTitle: null,
  customerName: 'Customer',
  village: 'Village',
  engineerId: RAVI,
  crewId: null,
  startsAt: at('2098-12-02T10:30'),
  endsAt: at('2098-12-02T11:30'),
  state: 'proposed',
  travelMin: null,
  overrideReason: null,
  conflicts: [],
  lat: null,
  lng: null,
  byAssistant: false,
  byOrchestrator: false,
};

/** What each call of the action was sent: the reason, and the time away the form had shown. */
const sent = (action: ReturnType<typeof vi.fn>) =>
  action.mock.calls.map(([input]) => {
    const { overrideReason, seenAway } = input as { overrideReason?: string; seenAway?: unknown };
    return [overrideReason ?? null, seenAway ?? []];
  });

const shown = () => document.body.textContent;

async function press(name: string): Promise<void> {
  await click(button(name));
  await settled();
}

async function type(label: string, words: string): Promise<void> {
  const text = document.querySelector('textarea');
  if (text === null) throw new Error('no reason is asked');
  expect(document.querySelector(`label[for="${text.id}"]`)?.textContent).toContain(label);
  await acted(() => {
    text.value = words;
    text.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
  actions.visitContact.mockResolvedValue({ ok: true, data: null });
});
afterEach(unmount);

describe('a visit moved', () => {
  const done = vi.fn();
  const moving = () =>
    mount(
      <VisitForm
        target={{ mode: 'move', entityId: 1, slot, label: 'PRJ/0001' }}
        assignees={{ engineers: [{ id: RAVI, name: 'Ravi' }], crews: [] }}
        today="2098-12-01"
        nameOf={nameOf}
        onClose={() => undefined}
        onDone={done}
      />,
    );
  beforeEach(() => done.mockReset());

  it('onto leave the check did not name: the form says who is on leave, and asks for a reason', async () => {
    actions.checkScheduleVisit.mockResolvedValue({
      ok: true,
      data: { conflicts: [], travelMin: null },
    });
    actions.moveSlot.mockResolvedValueOnce(refused('schedule_conflict', [LEAVE]));
    actions.moveSlot.mockResolvedValueOnce({ ok: true, data: {} });
    await moving();
    await press('Move visit');
    expect(shown()).toContain('Ravi is away at this time (Leave).');
    // Without a reason it goes no further.
    await press('Book anyway');
    expect(shown()).toContain(en.schedule.visit.reasonMissing);
    expect(actions.moveSlot).toHaveBeenCalledTimes(1);
    await type('Why book it anyway', 'They come in for an hour');
    await press('Book anyway');
    expect(sent(actions.moveSlot)).toEqual([
      [null, []],
      ['They come in for an hour', SEEN],
    ]);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('with a reason typed for another clash: the leave is named and asked about before it is saved', async () => {
    actions.checkScheduleVisit.mockResolvedValue({
      ok: true,
      data: { conflicts: [VISIT], travelMin: null },
    });
    actions.moveSlot.mockResolvedValueOnce(refused('schedule_conflict_unseen', [VISIT, LEAVE]));
    actions.moveSlot.mockResolvedValueOnce({ ok: true, data: {} });
    await moving();
    await press('Move visit');
    expect(shown()).toContain('Ravi already has a visit for PRJ/0002 at this time.');
    expect(shown()).not.toContain('Leave');
    await type('Why book it anyway', 'Both are short');
    await press('Book anyway');
    // The form knew of no time away, and says so to the save.
    expect(sent(actions.moveSlot)).toEqual([['Both are short', []]]);
    expect(done).not.toHaveBeenCalled();
    expect(shown()).toContain('Ravi already has a visit for PRJ/0002 at this time.');
    expect(shown()).toContain('Ravi is away at this time (Leave).');
    expect(shown()).toContain(en.errors.schedule_conflict_unseen);
    await press('Book anyway');
    expect(sent(actions.moveSlot).at(-1)).toEqual(['Both are short', SEEN]);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('a visit confirmed from its details', () => {
  const done = vi.fn();
  beforeEach(() => done.mockReset());

  it('says who is on leave when the save finds it, with a reason or without', async () => {
    actions.checkScheduleVisit.mockResolvedValue({
      ok: true,
      data: { conflicts: [], travelMin: null },
    });
    actions.confirmSlot.mockResolvedValueOnce(refused('schedule_conflict', [VISIT]));
    actions.confirmSlot.mockResolvedValueOnce(refused('schedule_conflict_unseen', [VISIT, LEAVE]));
    actions.confirmSlot.mockResolvedValueOnce({ ok: true, data: {} });
    await mount(
      <SlotDialog
        slot={slot}
        entityId={1}
        assigneeName="Ravi"
        now={at('2098-12-01T09:00')}
        nameOf={nameOf}
        onMove={() => undefined}
        onClose={() => undefined}
        onDone={done}
      />,
    );
    await settled();
    await press('Confirm visit');
    expect(shown()).toContain('Ravi already has a visit for PRJ/0002 at this time.');
    await type('Why book it anyway', 'Both are short');
    await press('Book anyway');
    expect(shown()).toContain('Ravi is away at this time (Leave).');
    expect(done).not.toHaveBeenCalled();
    await press('Book anyway');
    expect(sent(actions.confirmSlot)).toEqual([
      [null, []],
      ['Both are short', []],
      ['Both are short', SEEN],
    ]);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('somebody added to a crew', () => {
  it('is said to be on leave, once for all the crew’s visits it meets, and asked about again', async () => {
    const changed = vi.fn();
    const leave = { ...LEAVE, personId: MEERA };
    actions.saveCrew.mockResolvedValueOnce(refused('crew_schedule_conflict', [VISIT]));
    actions.saveCrew.mockResolvedValueOnce(
      refused('crew_schedule_conflict_unseen', [VISIT, leave, leave]),
    );
    actions.saveCrew.mockResolvedValueOnce({ ok: true, data: {} });
    await mount(
      <CrewsPanel
        entityId={1}
        crews={[
          {
            id: id(6),
            entityId: 1,
            name: 'Crew A',
            leadId: RAVI,
            memberIds: [RAVI, MEERA],
            archivedAt: null,
          },
        ]}
        people={[
          { id: RAVI, name: 'Ravi' },
          { id: MEERA, name: 'Meera' },
        ]}
        onChanged={changed}
      />,
    );
    await press('Edit');
    await press('Save crew');
    expect(shown()).toContain('Ravi already has a visit for PRJ/0002 when this crew has one.');
    await type('Why add them anyway', 'The first job ends early');
    await press('Save crew');
    const said = 'Meera is away when this crew has a visit (Leave).';
    expect(shown().split(said)).toHaveLength(2);
    expect(shown()).toContain("Adding them makes 2 clashes with this crew's visits");
    expect(shown()).toContain(en.errors.crew_schedule_conflict_unseen);
    expect(changed).not.toHaveBeenCalled();
    await press('Save crew');
    expect(sent(actions.saveCrew)).toEqual([
      [null, []],
      ['The first job ends early', []],
      ['The first job ends early', [{ personId: MEERA, kind: 'leave' }]],
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
