import { DndContext } from '@dnd-kit/core';
import type {
  BoardSlotDto,
  QueueItemDto,
  ScheduleBoardDto,
  ScheduleConflictDto,
  ScheduleVisitDto,
  UnavailabilityListItemDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { Agenda } from './agenda';
import { AwayList } from './away-list';
import { ClashBand } from './clash-band';
import { CompanyRow } from './company-row';
import { ConflictList } from './conflict-list';
import { CrewList } from './crew-list';
import { DayColumns } from './day-columns';
import { DayBar } from './day-bar';
import { DayList } from './day-list';
import { NeedsSomebody } from './needs-somebody';
import { VisitBand, VisitFacts } from './visit-parts';
import { WaitingList } from './waiting-list';
import { WeekTable } from './week-table';

vi.mock('../../actions/schedule', () => ({
  cancelSlot: vi.fn(),
  confirmSlot: vi.fn(),
  doneSlot: vi.fn(),
  moveSlot: vi.fn(),
  removeUnavailability: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

// The schedule's parts, drawn with the catalogue (docs/runs/phase7/vs-visits.md, points 4 to 10).
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}
/** What a person reads: the words alone, a space between two parts. */
const read = (node: ReactNode) =>
  render(node)
    // A day is held together inside its sentence.
    .replace(/<span class="whitespace-nowrap">(\d{2}-\d{2}-\d{4})<\/span>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');

const RAVI = '01990000-0000-7000-8000-00000000c501';
const ASHA = '01990000-0000-7000-8000-00000000c502';
const CREW = '01990000-0000-7000-8000-00000000c503';
const OTHER = '01990000-0000-7000-8000-00000000c504';
const DAY = '2026-12-02';
const at = (ist: string) =>
  new Date(`${ist.includes('T') ? ist : `${DAY}T${ist}`}:00+05:30`).toISOString();
const names = { [RAVI]: 'Ravi', [ASHA]: 'Asha' };

const slot: BoardSlotDto = {
  id: '01990000-0000-7000-8000-00000000c505',
  projectId: '01990000-0000-7000-8000-00000000c506',
  milestoneId: '01990000-0000-7000-8000-00000000c507',
  subsidyStage: null,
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
const clash = (over: Partial<ScheduleConflictDto> = {}): ScheduleConflictDto => ({
  kind: 'double_booking',
  personId: RAVI,
  slotId: OTHER,
  projectNo: 'PRJ/0002',
  customerName: null,
  unavailabilityId: null,
  unavailabilityKind: null,
  neededMin: null,
  gapMin: null,
  ...over,
});
const TRAVEL = clash({ kind: 'travel_time', projectNo: null, neededMin: 47, gapMin: 16 });
const IN_TRAINING = clash({
  kind: 'unavailable',
  slotId: null,
  projectNo: null,
  unavailabilityId: OTHER,
  unavailabilityKind: 'training',
});

const board: ScheduleBoardDto = {
  firstDay: DAY,
  days: 1,
  view: 'engineer',
  rows: [
    { id: RAVI, kind: 'engineer', name: 'Ravi', memberIds: [] },
    { id: ASHA, kind: 'engineer', name: 'Asha', memberIds: [] },
  ],
  slots: [slot],
  away: [],
  busy: [],
  holidays: [],
  people: [],
  crewMembers: [],
  truncated: false,
};
/** 08:00 on the day: the line of now stands in it. */
const NOW = Date.parse(at('08:00'));
const dayOf = (over: Partial<ScheduleBoardDto> = {}) => (
  <DndContext id="test">
    <DayColumns
      entityId={1}
      board={{ ...board, ...over }}
      day={DAY}
      now={NOW}
      names={names}
      ghost={undefined}
    />
  </DndContext>
);
const WEEK = ['2026-11-30', '2026-12-01', DAY, '2026-12-03', '2026-12-04', '2026-12-05'];
const weekOf = (over: Partial<ScheduleBoardDto> = {}, days: readonly string[] = WEEK) => (
  <DndContext id="test">
    <WeekTable entityId={1} board={{ ...board, days: 7, ...over }} days={days} today={DAY} />
  </DndContext>
);

const agendaOf = (over: Partial<ScheduleBoardDto> = {}, days: readonly string[] = [DAY]) => {
  const shown = { ...board, ...over };
  return (
    <Agenda
      entityId={1}
      board={shown}
      days={days}
      names={names}
      crews={Object.fromEntries(shown.crewMembers.map((crew) => [crew.crewId, crew.name]))}
    />
  );
};

describe('the company of the schedule', () => {
  it('is one box on a phone and a row of buttons on a computer, each with what waits there', () => {
    const html = render(
      <CompanyRow
        address={{ entityId: 2, day: DAY, tab: 'day' }}
        companies={[
          { id: 1, name: 'Shakti Supreme', waiting: 27 },
          { id: 2, name: 'Agro Solar Hub', waiting: 0 },
          { id: 3, name: 'RCREF', waiting: undefined },
        ]}
      />,
    );
    const [phone = '', computer = ''] = html.split('<div class="max-md:hidden">');
    expect(phone).toContain('<div class="md:hidden">');
    expect(phone).toMatch(/<select[^>]*aria-label="Company"/);
    expect(phone.match(/<option[^>]*>[^<]*/g)?.map((one) => one.replace(/^[^>]*>/, ''))).toEqual([
      'Shakti Supreme, 27 waiting',
      'Agro Solar Hub, none waiting',
      'RCREF',
    ]);
    expect(phone).toMatch(/<option[^>]*selected=""[^>]*>Agro Solar Hub/);
    expect(computer.match(/type="radio"/g)).toHaveLength(3);
  });
});

describe('a clash in words', () => {
  it('names whom and with what, for each', () => {
    const gone = clash({ kind: 'cannot_go', slotId: null, projectNo: null });
    const conflicts = [clash({ customerName: 'Gita Bai' }), IN_TRAINING, TRAVEL, gone];
    const words = read(<ConflictList conflicts={conflicts} names={names} />);
    expect(words).toContain('This clashes with 4 other bookings');
    // Nobody is booked twice when it is only that somebody cannot go.
    const alone = read(<ConflictList conflicts={[gone]} names={names} />);
    expect(alone).toContain('Not everybody on this visit can go');
    expect(alone).not.toContain('another booking');
    expect(words).toContain('Ravi already has a visit for Gita Bai at this time.');
    expect(words).toContain('Ravi cannot go on visits here. Choose somebody else.');
    // A customer whose details were removed has a number only.
    expect(read(<ConflictList conflicts={[clash()]} names={names} />)).toContain(
      'Ravi already has a visit for PRJ/0002 at this time.',
    );
    expect(words).toContain('Ravi is in training at this time.');
    expect(words).toContain('Ravi needs 47 minutes on the road and has 16.');
  });

  it('says of another company’s booking only that the person is busy or away', () => {
    const words = read(
      <ConflictList
        conflicts={[clash({ projectNo: null }), { ...IN_TRAINING, unavailabilityKind: null }]}
        names={names}
      />,
    );
    expect(words).toContain('Ravi already has a visit at this time.');
    expect(words).toContain('Ravi is away at this time.');
    expect(words).not.toMatch(/training|leave|PRJ/);
  });

  it('stands above the board one at a time, with the way to the visit', () => {
    const visits = [
      { ...slot, conflicts: [clash()] },
      { ...slot, id: OTHER, customerName: 'Suresh Jat', village: null, conflicts: [TRAVEL] },
    ];
    const html = render(<ClashBand entityId={1} visits={visits} names={names} day={DAY} />);
    expect(html).toContain('2 visits need a look');
    expect(html).toContain('Kamla Devi, Sikar, at 10:30.');
    expect(html).not.toContain('Suresh Jat');
    expect(html).toContain('Show the next');
    expect(html).toContain(`href="/projects/schedule/1/${slot.id}"`);
    const one = read(
      <ClashBand entityId={1} visits={visits.slice(0, 1)} names={names} day={undefined} />,
    );
    expect(one).toContain('Kamla Devi, Sikar, on 02-12-2026 at 10:30.');
    expect(one).not.toContain('Show the next');
    // One that began the evening before the day shown says so.
    const night = visits.slice(0, 1);
    const after = <ClashBand entityId={1} visits={night} names={names} day="2026-12-03" />;
    expect(read(after)).toContain('Kamla Devi, Sikar, on 02-12-2026 at 10:30.');
    expect(render(<ClashBand entityId={1} visits={[]} names={names} day={undefined} />)).toBe('');
  });
});

describe('the day by the hour', () => {
  it('puts each visit in its engineer’s column as a link that the keyboard opens', () => {
    const html = render(dayOf());
    expect(html).toContain('aria-label="Ravi, 1 visit"');
    expect(html).toContain('aria-label="Asha, No visit"');
    // Named by what it shows, so its name and its words are the same (axe label-content).
    expect(html).toMatch(
      new RegExp(`<a [^>]*href="/projects/schedule/1/${slot.id}"[^>]*>.*?Kamla Devi`, 's'),
    );
    const words = read(dayOf());
    expect(words).toContain('Kamla Devi Site survey, Sikar 10:30 to 11:30 Not confirmed yet');
    expect(words).toContain('It is 08:00');
  });

  it('says a clash on the visit itself, and no longer once it is over', () => {
    const clashing = { ...slot, conflicts: [TRAVEL] };
    expect(read(dayOf({ slots: [clashing] }))).toContain('Clash: 31 min short');
    expect(read(dayOf({ slots: [{ ...clashing, state: 'done' }] }))).not.toContain('Clash');
  });

  it('shows a crew’s visit in the column of each of its people, where it is not dragged', () => {
    const ofCrew = { ...slot, engineerId: null, crewId: CREW };
    const crewMembers = [{ crewId: CREW, name: 'Pumps', memberIds: [RAVI, ASHA] }];
    const html = render(dayOf({ slots: [ofCrew], crewMembers }));
    expect(html.match(/With the crew/g)).toHaveLength(2);
    expect(html).not.toContain('cursor-grab');
    const own = render(
      dayOf({
        view: 'crew',
        rows: [{ id: CREW, kind: 'crew', name: 'Pumps', memberIds: [RAVI, ASHA] }],
        slots: [ofCrew],
        crewMembers,
      }),
    );
    expect(own).not.toContain('With the crew');
    expect(own).toContain('cursor-grab');
  });

  it('says the hours of a person who is busy in another company, and nothing more of it', () => {
    const busy = [{ personId: ASHA, startsAt: at('10:00'), endsAt: at('13:00') }];
    const words = read(dayOf({ busy }));
    expect(words).toMatch(/Busy in another company 10:00 to 13:00/);
    // The head of her column no longer says that she has no visit.
    expect(render(dayOf({ busy }))).toContain('aria-label="Asha, Busy in another company"');
    expect(read(dayOf({ busy, slots: [] })).split('Busy in another company')).toHaveLength(3);
    expect(read(weekOf({ busy }))).toContain('Busy in another company, 10:00 to 13:00');
    expect(read(agendaOf({ busy }))).toContain('Asha is busy in another company, 10:00 to 13:00.');
  });

  it('puts the hour before the name on a short card beside another, and says both whole', () => {
    const half = { startsAt: at('13:30'), endsAt: at('14:00') };
    const two = [
      { ...slot, ...half },
      { ...slot, ...half, id: OTHER, customerName: 'Ramkishore Meena' },
    ];
    expect(read(dayOf({ slots: two }))).toMatch(/13:30 Ramkishore Meena .* 13:30 to 14:00/);
    expect(render(dayOf({ slots: two }))).toContain(
      'title="Ramkishore Meena, Sikar, 13:30 to 14:00"',
    );
    expect(read(dayOf({ slots: [{ ...slot, ...half }] }))).toContain('Kamla Devi, 13:30');
  });

  it('says both days of a visit over midnight, wherever it is shown', () => {
    const night = { ...slot, startsAt: at('2026-12-01T23:00'), endsAt: at('02:00') };
    expect(read(dayOf({ slots: [night] }))).toContain('01-12 23:00 to 02-12 02:00');
    // In the week on both days; moved from the day it starts on.
    const week = render(weekOf({ slots: [night] }));
    expect(week.split(`href="/projects/schedule/1/${slot.id}"`)).toHaveLength(3);
    expect(week.split('cursor-grab')).toHaveLength(2);
    const phone = read(agendaOf({ slots: [night] }));
    expect(phone).toContain('01-12 23:00');
    expect(phone).toContain('02:00');
  });

  it('names the public holiday of the day and of the week', () => {
    const holidays = [{ day: DAY, name: 'Republic Day' }];
    expect(read(weekOf({ holidays }))).toContain('Public holiday: Republic Day');
    expect(read(agendaOf({ holidays }, WEEK))).toContain(
      '02-12-2026 is a public holiday: Republic Day',
    );
    const bar = (day: string, holiday?: string) =>
      read(
        <DayBar
          address={{ entityId: 1, day, tab: 'day' }}
          days={[day]}
          today={DAY}
          holiday={holiday}
          engineers={[]}
        />,
      );
    expect(bar(DAY, 'Republic Day')).toContain('Public holiday: Republic Day');
    expect(bar('2026-12-06')).toContain('Sunday 06-12-2026');
  });

  it('names an archived crew on the phone', () => {
    const ofCrew = { ...slot, engineerId: null, crewId: CREW };
    const crewMembers = [{ crewId: CREW, name: 'Pumps', memberIds: [RAVI] }];
    expect(read(agendaOf({ slots: [ofCrew], crewMembers }))).toContain('Site survey, Pumps');
  });

  it('a visit that is over is not dragged', () => {
    expect(render(dayOf())).toContain('cursor-grab');
    for (const state of ['done', 'cancelled'] as const) {
      expect(render(dayOf({ slots: [{ ...slot, state }] }))).not.toContain('cursor-grab');
    }
  });

  it('says who is away, and of a crew which of its people', () => {
    const away = [
      {
        id: OTHER,
        personId: ASHA,
        startsAt: at('2026-12-01T00:00'),
        endsAt: at('2026-12-04T00:00'),
        kind: 'leave' as const,
        asked: false,
        ownCompany: true,
      },
    ];
    expect(read(dayOf({ away }))).toContain('Asha On leave On leave until 03-12-2026');
    expect(
      read(
        dayOf({
          view: 'crew',
          rows: [{ id: CREW, kind: 'crew', name: 'Pumps', memberIds: [RAVI, ASHA] }],
          slots: [],
          away,
        }),
      ),
    ).toContain('Asha: On leave until 03-12-2026');
  });
});

describe('leave asked for and not decided yet', () => {
  const asked = [
    {
      id: null,
      personId: RAVI,
      startsAt: at('2026-12-01T00:00'),
      endsAt: at('2026-12-04T00:00'),
      kind: null,
      asked: true,
      ownCompany: true,
    },
  ];

  it('is said on the day and in the week, and never what leave it is', () => {
    expect(read(dayOf({ away: asked }))).toContain('Asked to be away, not decided yet');
    const week = read(weekOf({ slots: [], away: asked }));
    expect(week).toContain('Asked to be away, not decided yet');
    expect(week).not.toContain('On leave');
  });

  it('leaves the visit no clash', () => {
    const met = clash({ kind: 'asked_away', slotId: null, projectNo: null });
    const html = read(dayOf({ slots: [{ ...slot, conflicts: [met] }] }));
    expect(html).not.toMatch(/clash/i);
  });
});

describe('the visits somebody else has to go on', () => {
  const one = {
    id: slot.id,
    projectNo: 'PRJ/0001',
    subsidyStage: null,
    stepKey: 'survey',
    stepTitle: null,
    customerName: 'Kamla Devi',
    village: 'Sikar',
    startsAt: at('2026-12-02T10:30'),
    endsAt: at('2026-12-02T11:30'),
    state: 'confirmed' as const,
    who: 'Ravi',
    ofCrew: false,
  };

  it('are named with the way to give each on, never why, and are nothing when there are none', () => {
    const html = render(<NeedsSomebody entityId={1} read={{ visits: [one], total: 3 }} />);
    expect(html).toContain('Somebody else has to go on 3 visits');
    expect(html).toContain('Kamla Devi, Sikar: Wed 02-12-2026 at 10:30');
    expect(html).toContain('Ravi. The person on this visit cannot come.');
    expect(html).toContain(`href="/projects/schedule/1/${slot.id}/move"`);
    expect(html).toContain('2 more are shown once these are given on.');
    expect(html).not.toContain('Later visits');
    expect(render(<NeedsSomebody entityId={1} read={{ visits: [], total: 0 }} />)).toBe('');
    // Many leave the board in sight: three stand open, the later ones behind their number.
    const visits = Array.from({ length: 5 }, (_, n) => ({
      ...one,
      id: `${one.id.slice(0, -1)}${String(n)}`,
    }));
    const many = render(<NeedsSomebody entityId={1} read={{ visits, total: 5 }} />);
    expect(many.slice(0, many.indexOf('<details')).match(/\/move"/g)).toHaveLength(3);
    expect(many.match(/\/move"/g)).toHaveLength(5);
    expect(many).toContain('Later visits');
  });
});

describe('the week', () => {
  it('is a table of people and days, with each visit in the day it starts', () => {
    const html = render(weekOf());
    expect(html).toContain('<th scope="row"');
    expect(html).toMatch(/<th scope="col"[^>]*>Wed 02-12, today<\/th>/);
    const cell = html.slice(html.indexOf(`data-cell="${RAVI}|${DAY}"`));
    expect(cell.slice(0, cell.indexOf('</td>'))).toContain('Kamla Devi');
    // Once in words; the card's title says the whole of it to the mouse.
    expect(read(weekOf()).match(/Kamla Devi/g)).toHaveLength(1);
  });

  it('marks the days of an approved leave, and not the day whose midnight ends it', () => {
    const away = [
      {
        id: OTHER,
        personId: RAVI,
        // 07-04-2036 to 08-04-2036: midnight to midnight in India.
        startsAt: '2036-04-06T18:30:00.000Z',
        endsAt: '2036-04-08T18:30:00.000Z',
        kind: 'leave' as const,
        asked: false,
        ownCompany: true,
      },
    ];
    const days = ['2036-04-07', '2036-04-08', '2036-04-09', '2036-04-10'];
    const html = render(weekOf({ slots: [], away }, days));
    expect(html.match(/>On leave</g)).toHaveLength(2);
  });
});

describe('the phone’s list', () => {
  const agenda = (over: Partial<ScheduleBoardDto> = {}, days: readonly string[] = [DAY]) => (
    <Agenda
      entityId={1}
      board={{ ...board, ...over }}
      days={days}
      names={names}
      crews={{ [CREW]: 'Pumps' }}
    />
  );

  it('has every visit in order, each opening its page, and nothing to drag', () => {
    const later = {
      ...slot,
      id: OTHER,
      customerName: 'Suresh Jat',
      village: null,
      engineerId: null,
      crewId: CREW,
      state: 'confirmed' as const,
      startsAt: at('14:00'),
      endsAt: at('15:00'),
    };
    const html = render(agenda({ slots: [slot, later] }));
    expect(html).toContain(`href="/projects/schedule/1/${slot.id}"`);
    expect(html).not.toContain('cursor-grab');
    expect(read(agenda({ slots: [slot, later] }))).toMatch(
      /10:30 11:30 Kamla Devi, Sikar Site survey, Ravi Not confirmed yet .*14:00 15:00 Suresh Jat Site survey, Pumps Booked/,
    );
  });

  it('says that a day or a week has no visit', () => {
    expect(read(agenda({ slots: [] }))).toContain('No visit is booked for this day.');
    expect(read(agenda({ slots: [] }, WEEK))).toContain('No visit is booked in this week.');
    expect(read(agenda({}, WEEK))).toContain('Wednesday, 02-12');
  });
});

describe('the projects that wait for a visit', () => {
  const item = (over: Partial<QueueItemDto> = {}): QueueItemDto => ({
    projectId: slot.projectId,
    projectNo: 'PRJ/0001',
    milestoneId: slot.milestoneId,
    subsidyStage: null,
    stepKey: 'survey',
    stepTitle: null,
    customerName: 'Kamla Devi',
    village: 'Sikar',
    waitingSince: at('2026-11-20T10:00'),
    daysWaited: 12,
    late: true,
    ...over,
  });
  const list = (items: QueueItemDto[], total = items.length) => (
    <WaitingList entityId={1} items={items} total={total} />
  );

  it('says whose, what for and since when, with Book named for the customer', () => {
    const html = render(list([item()]));
    expect(html).toContain('aria-label="Book a visit to Kamla Devi, Sikar"');
    expect(html).toContain(`href="/projects/schedule/new?company=1&amp;project=${slot.projectId}"`);
    expect(read(list([item()]))).toContain('Site survey 12 days, late');
    expect(read(list([item({ late: false, daysWaited: 0 })]))).toContain('Since today');
  });

  it('names the subsidy stage a PM Surya Ghar project waits at', () => {
    const qc = item({ milestoneId: null, subsidyStage: 'qc', stepKey: 'qc', customerName: null });
    const words = read(list([qc]));
    expect(words).toContain('Quality check');
    expect(words).toContain('Customer details removed, Sikar');
  });

  it('keeps a long list short, and says so when not all of it is here', () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      item({ projectId: `${slot.projectId.slice(0, -2)}${String(10 + i)}` }),
    );
    expect(read(list(many))).toContain('2 more');
    expect(read(list(many))).not.toContain('longest are shown');
    expect(read(list(many, 130))).toContain('The 10 that have waited longest are shown.');
    expect(read(list([]))).toContain('No project waits for a visit now.');
  });
});

describe('time away', () => {
  const away = (over: Partial<UnavailabilityListItemDto>): UnavailabilityListItemDto => ({
    id: OTHER,
    entityId: 1,
    personId: RAVI,
    startsAt: '2036-04-06T18:30:00.000Z',
    endsAt: '2036-04-08T18:30:00.000Z',
    kind: 'leave',
    note: null,
    createdBy: ASHA,
    createdAt: '2036-03-01T04:00:00.000Z',
    approvedLeave: true,
    leaveRequestId: CREW,
    ...over,
  });
  const list = (item: UnavailabilityListItemDto, today = '2036-04-01') => (
    <AwayList entityId={1} items={[item]} names={names} today={today} />
  );
  const REMOVE = 'aria-label="Remove the time away of Ravi"';

  it('ends approved leave on its last day, leads to HR and offers no Remove', () => {
    const html = render(list(away({})));
    expect(read(list(away({})))).toContain('07-04-2036 to 08-04-2036 2 days');
    expect(html).not.toContain('09-04-2036');
    expect(html).toContain('href="/hr/leave"');
    expect(html).not.toContain(REMOVE);
    // Without a request the reader may open, the words stay and the link goes.
    const unread = render(list(away({ leaveRequestId: null })));
    expect(unread).toContain('From approved leave');
    expect(unread).not.toContain('href="/hr/leave"');
  });

  it('keeps the Remove of time away a person recorded, and says hours where they are not days', () => {
    const own = away({
      approvedLeave: false,
      leaveRequestId: null,
      kind: 'training',
      startsAt: at('2036-04-07T10:00'),
      endsAt: at('2036-04-07T13:30'),
    });
    expect(render(list(own))).toContain(REMOVE);
    expect(read(list(own, '2036-04-07'))).toMatch(/Training .*07-04-2036, 10:00 to 13:30 Now/);
  });
});

describe('the crews', () => {
  it('says who leads, who is in it and its next visit', () => {
    const crew = {
      id: CREW,
      entityId: 1,
      name: 'Pumps',
      leadId: RAVI,
      memberIds: [ASHA, RAVI],
      members: [
        { id: ASHA, name: 'Asha', standing: 'goes' as const },
        { id: RAVI, name: 'Ravi', standing: 'goes' as const },
      ],
      visitsToCome: 1,
      archivedAt: null,
      nextVisit: {
        id: slot.id,
        state: 'confirmed' as const,
        projectNo: 'PRJ/0001',
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        customerName: 'Kamla Devi',
        village: 'Sikar',
      },
    };
    const words = read(
      <CrewList
        entityId={1}
        crews={[
          crew,
          {
            ...crew,
            id: OTHER,
            name: 'Roofs',
            memberIds: [RAVI],
            nextVisit: null,
            visitsToCome: 0,
          },
        ]}
        names={names}
      />,
    );
    expect(words).toContain(
      'Pumps Ravi leads, with Asha Next visit 02-12-2026 at 10:30, Kamla Devi, Sikar',
    );
    expect(words).toContain('Roofs Ravi leads No visit booked');
  });
});

describe('one visit', () => {
  const visit = (
    over: Partial<ScheduleVisitDto> = {},
    of: Partial<BoardSlotDto> = {},
  ): ScheduleVisitDto => ({
    visit: { ...slot, ...of },
    who: 'Ravi',
    people: [{ id: RAVI, name: 'Ravi' }],
    projectState: 'active',
    passed: false,
    confirmedAt: null,
    doneAt: null,
    doneNote: null,
    cancelReason: null,
    day: [],
    away: [],
    moveTo: null,
    ...over,
  });
  const band = (seen: ScheduleVisitDto, clashing = false, now = NOW) => (
    <VisitBand
      read={seen}
      acted={{ entityId: 1, visit: seen.visit, who: 'Ravi' }}
      clashing={clashing}
      now={new Date(now)}
    />
  );

  it('its band says what it needs, or how it ended', () => {
    expect(read(band(visit()))).toContain('The time is kept, and nobody is told yet');
    expect(read(band(visit({ passed: true })))).toContain('gone by without being confirmed');
    // Begun, it can be moved or cancelled and no longer confirmed: nobody is asked to.
    const begun = read(band(visit(), false, Date.parse(at('10:45'))));
    expect(begun).toContain('gone by without being confirmed');
    expect(begun).not.toContain('Confirm it');
    expect(render(band(visit({}, { state: 'confirmed' })))).toBe('');
    expect(read(band(visit({ passed: true }, { state: 'confirmed' })))).toContain(
      'This visit should be over',
    );
    expect(read(band(visit({ doneNote: 'Roof measured' }, { state: 'done' })))).toContain(
      'This visit is done Roof measured',
    );
    expect(
      read(band(visit({ cancelReason: 'The customer is away' }, { state: 'cancelled' }))),
    ).toContain('This visit is cancelled The customer is away');
    // Whoever was to go has left: another hour would not mend it, another person does.
    const left = [clash({ kind: 'cannot_go', slotId: null, projectNo: null })];
    const gone = read(band(visit({}, { state: 'confirmed', conflicts: left }), true));
    expect(gone).toContain('Somebody else has to go on this visit');
    expect(gone).toContain('Choose who goes');
    // One who has not signed in yet has not left.
    const notYet = clash({ kind: 'no_sign_in', slotId: null, projectNo: null });
    const waits = read(band(visit({}, { state: 'confirmed', conflicts: [notYet] }), true));
    expect(waits).toContain('Whoever goes on this visit cannot sign in yet');
    expect(waits).toContain('Ravi cannot sign in yet. Choose somebody else.');
    expect(waits).toContain('Choose who goes');
    expect(waits).not.toContain('cannot go on visits here');
    const both = read(band(visit({}, { state: 'confirmed', conflicts: [...left, clash()] }), true));
    expect(both).toContain('This visit clashes with another booking');
    expect(read(band(visit({ projectState: 'on_hold' })))).toContain('is on hold');
    expect(read(band(visit({ projectState: 'completed' })))).toContain('has ended');
  });

  it('a clash comes with the first free time, or the way to look for one', () => {
    const at1 = { startsAt: at('14:00'), endsAt: at('15:00'), travelMin: null };
    const clashing = visit({ moveTo: at1 }, { conflicts: [clash()] });
    const words = read(band(clashing, true));
    expect(words).toContain('Ravi already has a visit for PRJ/0002 at this time.');
    expect(words).toContain('This visit is not confirmed yet.');
    expect(words).toContain('Move it to 14:00');
    const nextDay = visit({
      moveTo: {
        startsAt: at('2026-12-03T09:00'),
        endsAt: at('2026-12-03T10:00'),
        travelMin: 20,
      },
    });
    expect(read(band(nextDay, true))).toContain('Move it to 03-12-2026, 09:00');
    expect(render(band(visit(), true))).toContain(`href="/projects/schedule/1/${slot.id}/move"`);
  });

  it('its facts say when, who, what for and who chose the time', () => {
    const facts = (of: Partial<BoardSlotDto>, over: Partial<ScheduleVisitDto> = {}) =>
      read(<VisitFacts entityId={1} read={visit(over, of)} />);
    const plain = facts({ travelMin: 25 });
    expect(plain).toContain('Wednesday 02-12-2026, 10:30 to 11:30');
    expect(plain).toContain('25 minutes from the visit before');
    expect(plain).not.toContain('Who chose it');
    expect(facts({ byAssistant: true })).toContain('The customer, on WhatsApp');
    expect(facts({ byOrchestrator: true })).toContain('The assistant');
    expect(facts({ overrideReason: 'Next door' })).toContain('Next door');
    expect(
      facts(
        { engineerId: null, crewId: CREW },
        {
          who: 'Pumps',
          people: [
            { id: RAVI, name: 'Ravi' },
            { id: ASHA, name: 'Asha' },
          ],
        },
      ),
    ).toContain('Pumps: Ravi, Asha');
  });

  it('the day around it stands in order, and another company’s visit only by its time', () => {
    const day = [
      {
        startsAt: at('08:30'),
        endsAt: at('09:30'),
        personIds: [RAVI],
        visit: null,
      },
      {
        startsAt: at('13:00'),
        endsAt: at('14:00'),
        personIds: [RAVI],
        visit: {
          id: OTHER,
          customerName: 'Suresh Jat',
          village: 'Chomu',
          stepKey: 'install',
          stepTitle: null,
        },
      },
    ];
    const words = read(
      <DayList entityId={1} read={visit({ day: day as unknown as ScheduleVisitDto['day'] })} />,
    );
    expect(words).toMatch(
      /08:30 Busy in another company 08:30 to 09:30 10:30 This visit 10:30 to 11:30 13:00 Suresh Jat, Chomu/,
    );
  });
});
