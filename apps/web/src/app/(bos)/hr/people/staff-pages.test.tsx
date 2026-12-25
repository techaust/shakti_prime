import {
  newId,
  type EmployeeSheetDto,
  type LeaveRequestRowDto,
  type PermissionGrant,
  type PersonFiguresDto,
  type PersonStandingDto,
  type StaffPageDto,
  type StaffRowDto,
} from '@shakti/contracts';
import type { ReactNode } from 'react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// The staff list, one person and their form, drawn from stand-in answers: what each says with much,
// little and nothing on it, who may do what, and that nothing stands where the read left a part
// out. The reads are proved on the database (`staff-reads.test.ts`, `who-sees-pay.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  listStaff: vi.fn(),
  getEmployee: vi.fn(),
  readPersonFigures: vi.fn(),
  getHrChoices: vi.fn(),
  listAttendanceSites: vi.fn(),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
  reinstateEmployee: vi.fn(),
  cancelLeaving: vi.fn(),
  readEmployeeLeaving: vi.fn(),
  readPersonStanding: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/hr/people',
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock(
  'next-intl/server',
  async () => (await import('../../../../screens/render-page')).serverWords,
);
vi.mock('../../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 3, entityName: 'Agro Solar Hub' },
        ],
      },
    }),
}));
vi.mock('../../../../actions/hr', () => actions);
// The menu is fetched when the pointer reaches it; here it stands open under its button's name.
vi.mock('@shakti/ui/more-menu', () => ({
  MoreMenu: ({ label, items }: { label: string; items: { id: string; label: ReactNode }[] }) => (
    <ul aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>{item.label}</li>
      ))}
    </ul>
  ),
}));
vi.mock('../../../../actions/attendance', () => ({
  listAttendanceSites: actions.listAttendanceSites,
}));

const { default: StaffPage } = await import('./page');
const { default: PersonPage } = await import('./[id]/page');
const { default: NewPersonPage } = await import('./new/page');
const { default: EditPersonPage } = await import('./[id]/edit/page');

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T06:00:00.000Z') });
afterAll(() => {
  vi.useRealTimers();
});

const ME = newId();
function as(permissions: PermissionGrant[], entityIds = [1, 3]): void {
  caller.principal = { id: ME, kind: 'user', entityIds, permissions };
}
const OWN: PermissionGrant[] = [{ key: 'hr.leave.request', scope: 'own' }];
const LEAD: PermissionGrant[] = [...OWN, { key: 'hr.leave.approve', scope: 'team' }];
const HR: PermissionGrant[] = [
  ...OWN,
  { key: 'hr.leave.approve', scope: 'entity' },
  { key: 'hr.employee.write', scope: 'all' },
  { key: 'hr.incentive.manage', scope: 'all' },
];
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const refused = (error = 'internal') => Promise.resolve({ ok: false, error });

const row = (over: Partial<StaffRowDto>): StaffRowDto => ({
  id: newId(),
  entityId: 1,
  name: 'Mohan Lal',
  office: 'Head office',
  managerName: 'Meena Joshi',
  shiftName: 'Office',
  joinedOn: '2025-04-01',
  leftOn: null,
  signsIn: true,
  ...over,
});
const found = (
  rows: StaffRowDto[],
  counts: StaffPageDto['counts'] = {
    here: 30,
    left: 4,
    missing: { any: 3, shift: 1, manager: 1, leave: 2 },
  },
  nextCursor: string | null = null,
) => ok<StaffPageDto>({ counts, rows, nextCursor });

const NOTHING: PersonStandingDto = {
  openLeads: [],
  projects: [],
  visits: [],
  chats: [],
  leaveToDecide: [],
  correctionsToDecide: [],
  claimsToDecide: [],
  teams: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  as(HR);
  actions.readEmployeeLeaving.mockReturnValue(ok({ signIn: 'open', someoneTold: true }));
  actions.readPersonStanding.mockReturnValue(ok(NOTHING));
});

describe('Staff', () => {
  const page = async (query: Record<string, string> = {}) =>
    pageMarkup(await StaffPage({ searchParams: Promise.resolve(query) }));

  it('opens for HR on what is missing, with what it does and the button that settles it', async () => {
    const noShift = row({ name: 'Sunil Kumawat', missing: ['shift', 'leave'] });
    const noManager = row({ name: 'Rekha Bhati', entityId: 3, missing: ['manager'] });
    const noLeave = row({ name: 'Dinesh Gurjar', missing: ['leave'] });
    actions.listStaff.mockReturnValue(found([noShift, noManager, noLeave]));
    const html = await page();
    expect(actions.listStaff).toHaveBeenCalledWith({ view: 'missing', limit: 50 });
    expect(html).toContain(`href="/hr/people/${noShift.id}/edit?for=shift"`);
    expect(html).toContain('Set the shift of Sunil Kumawat');
    expect(html).toContain('No leave given');
    expect(html).toContain('Choose a manager for Rekha Bhati');
    expect(html).toContain('Head office, Agro Solar Hub');
    expect(html).toContain('Give leave to Dinesh Gurjar');
    expect(html).toContain('No leave given (2)');
    expect(html).toContain('href="/hr/people/new"');
  });

  it('opens on who works here when nothing is missing, and when a name is looked for', async () => {
    const counts = { here: 1, left: 0, missing: { any: 0, shift: 0, manager: 0, leave: 0 } };
    actions.listStaff.mockImplementation(({ view }: { view: string }) =>
      found(view === 'here' ? [row({ today: 'late' })] : [], counts),
    );
    const html = await page();
    expect(html).toContain('In, late');
    expect(html).toContain('01-04-2025');
    actions.listStaff.mockClear();
    await page({ q: ' mohan ' });
    expect(actions.listStaff).toHaveBeenCalledTimes(1);
    expect(actions.listStaff).toHaveBeenCalledWith({ view: 'here', q: 'mohan', limit: 50 });
  });

  it('keeps the view, the search and what is missing as the list grows', async () => {
    actions.listStaff.mockReturnValue(found([row({ missing: ['shift'] })], undefined, 'next'));
    const html = await page({ view: 'missing', lacks: 'shift', q: 'mo', show: '6' });
    expect(actions.listStaff).toHaveBeenCalledWith(
      expect.objectContaining({ view: 'missing', lacks: 'shift', q: 'mo' }),
    );
    expect(html).toContain('The first');
    expect(await page({ view: 'here', q: 'mo' })).toContain(
      'href="/hr/people?view=here&q=mo&show=2"',
    );
  });

  it('asks for one company’s staff when the reader works in several', async () => {
    actions.listStaff.mockReturnValue(found([row({ missing: ['shift'] })], undefined, 'next'));
    const html = await page({ view: 'missing', company: '3' });
    expect(actions.listStaff).toHaveBeenCalledWith({ view: 'missing', entityId: 3, limit: 50 });
    expect(html).toContain('All companies');
    expect(html).toContain('href="/hr/people?view=here&company=3"');
    expect(html).toContain('href="/hr/people?view=missing&company=3&show=2"');
    expect(html).toContain('href="/hr/people/new?company=3"');
    await expect(page({ company: '2' })).rejects.toThrow('not found');
    as(HR, [1]);
    expect(await page()).not.toContain('All companies');
  });

  it('says of somebody who joins later when they join, in place of where they are today', async () => {
    actions.listStaff.mockReturnValue(
      found([row({ joinedOn: '2027-01-20' }), row({ today: 'in' })]),
    );
    const html = await page({ view: 'here' });
    // Once in the table, once in the same row on a phone.
    expect(html.split('Joins on 20-01-2027')).toHaveLength(3);
    expect(html).toContain('In, on time');
    expect(await one(sheet({ joinedOn: '2027-01-20' }))).toMatch(
      /Joins on (<span[^>]*>)?20-01-2027(<\/span>)?\./,
    );
  });

  it('has nothing of what is missing, nor Add a person, for a team lead', async () => {
    as(LEAD);
    actions.listStaff.mockReturnValue(found([row({})], { here: 1, left: 0 }));
    const html = await page({ view: 'missing', lacks: 'shift' });
    expect(actions.listStaff).toHaveBeenCalledWith({ view: 'here', limit: 50 });
    expect(html).not.toContain('Something missing');
    expect(html).not.toContain('Add a person');
    // Nobody's attendance came with the read, so no column says where anybody is.
    expect(html).not.toContain('Today');
  });

  it('says of who left their last day, and says so of nobody and of a failure', async () => {
    actions.listStaff.mockReturnValue(found([row({ leftOn: '2026-11-30' })]));
    expect(await page({ view: 'left' })).toContain('30-11-2026');
    actions.listStaff.mockReturnValue(found([]));
    expect(await page({ view: 'left' })).toContain('Nobody has left');
    expect(await page({ view: 'left', q: 'zz' })).toContain('Nobody by that name here');
    actions.listStaff.mockReturnValue(refused());
    expect(await page()).toContain('The staff list did not load');
  });

  it('has somebody whose last day is still to come among who works here, with that day', async () => {
    actions.listStaff.mockReturnValue(found([row({ leftOn: '2027-01-31', missing: ['leave'] })]));
    expect(await page({ view: 'here' })).toContain('Leaves on 31-01-2027');
    expect(await page({ view: 'missing' })).toContain('Leaves on 31-01-2027');
    actions.listStaff.mockReturnValue(found([row({ leftOn: '2026-11-30' })]));
    expect(await page({ view: 'left' })).not.toContain('Leaves on');
  });

  it('is not there for whoever approves no leave', async () => {
    as(OWN);
    await expect(StaffPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('not found');
  });
});

const CASUAL = { id: newId(), name: 'Casual' };
const UNPAID = { id: newId(), name: 'Without pay' };
const PERSON = newId();
const sheet = (over: Partial<EmployeeSheetDto['employee']> = {}): EmployeeSheetDto => ({
  employee: {
    id: PERSON,
    entityId: 1,
    userId: null,
    name: 'Mohan Lal',
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
    joinedOn: '2025-04-01',
    active: true,
    leftOn: null,
    ...over,
  },
  phoneShown: false,
  managerName: null,
  shift: null,
  leaveTypes: [CASUAL],
  balances: [
    { leaveTypeId: UNPAID.id, leaveTypeName: 'Without pay', isPaid: false, days: 30 },
    { leaveTypeId: CASUAL.id, leaveTypeName: 'Casual', isPaid: true, days: 4.5 },
  ],
  requests: [],
  requestCount: 0,
  movements: [],
  movementCount: 0,
});
const totals = {
  daysPresent: 16.5,
  present: 16,
  late: 1,
  halfDays: 1,
  absent: 1,
  onLeave: 2,
  holidays: 0,
  weeklyOff: 4,
  waitingReview: 0,
};
/** Two days of leave, one of them a Sunday: the working days and the leave in them are the server's. */
const atWork = { month: '2026-12', totals, workingDays: 18, leaveDays: 1 };

const one = async (read: EmployeeSheetDto, figures: PersonFiguresDto = {}) => {
  actions.getEmployee.mockReturnValue(ok(read));
  actions.readPersonFigures.mockReturnValue(ok(figures));
  return pageMarkup(await PersonPage({ params: Promise.resolve({ id: PERSON }) }));
};

describe('one person', () => {
  it('shows HR what is missing, the month at work and the incentives, with the way to each', async () => {
    const user = newId();
    const html = await one(
      { ...sheet({ userId: user, phone: '+919800000001' }), phoneShown: true },
      {
        missing: ['shift'],
        attendance: atWork,
        incentives: {
          month: '2026-11',
          confirmed: false,
          totals: { earned: '5020.00', released: '0.00', waiting: '5020.00', withdrawn: '0.00' },
        },
      },
    );
    expect(html).toContain('No shift is set for Mohan Lal');
    expect(html).toContain(`href="/hr/people/${PERSON}/edit?for=shift"`);
    expect(html).toContain('16.5 of 18 days');
    expect(html).toContain('1 late, 1 half day, 1 on leave, 1 absent');
    expect(html).toContain('Earned in November 2026');
    expect(html).toContain('₹5,020');
    expect(html).toContain(`href="/hr/incentives?company=1&month=2026-11&payee=person%3A${user}"`);
    expect(html).toContain('98000 00001');
    expect(html).toContain('More about Mohan Lal');
  });

  it('counts the paid days left alone, the unpaid under them', async () => {
    const html = await one(sheet());
    expect(html).toContain('4.5 days');
    expect(html).toContain('Casual: 4.5, Without pay: 30, unpaid');
    expect(html).not.toContain('34.5');
  });

  it('says how many leaves and changes there are when only the newest are read', async () => {
    const movement: EmployeeSheetDto['movements'][number] = {
      id: newId(),
      entityId: 1,
      employeeId: PERSON,
      leaveTypeId: CASUAL.id,
      leaveTypeName: 'Casual',
      kind: 'grant',
      days: 1,
      reason: null,
      leaveRequestId: null,
      createdAt: '2026-04-01T06:00:00.000Z',
    };
    const long = {
      ...sheet(),
      requests: [leave({})],
      requestCount: 63,
      movements: [movement],
      movementCount: 71,
    };
    const html = await one(long);
    expect(html).toContain('The newest 1 of 63.');
    expect(html).toContain('The newest 1 of 71.');
    expect(html).toContain('>71<');
    expect(await one({ ...long, requestCount: 1, movementCount: 1 })).not.toContain('The newest');
  });

  it('lists several things that are missing, each with its button', async () => {
    const html = await one(sheet(), { missing: ['shift', 'manager', 'leave'] });
    expect(html).toContain('What is missing');
    expect(html).toContain('Set the shift of Mohan Lal');
    expect(html).toContain('Choose a manager for Mohan Lal');
    expect(html).toContain('Give leave to Mohan Lal');
  });

  it('has no word of what the read left out, and nothing to change, for a team lead', async () => {
    as(LEAD);
    const html = await one(sheet({ userId: newId() }));
    for (const word of ['At work in', 'Earned in', 'Phone number', 'Change details', 'More about'])
      expect(html, word).not.toContain(word);
    expect(html).toContain('4.5 days');
    expect(html).toContain('href="/hr/people"');
  });

  it('leads a person from their own record to their own pages', async () => {
    as(OWN);
    const html = await one(sheet({ userId: ME }), { attendance: atWork });
    expect(html).toContain('href="/my-work/attendance?company=1"');
    expect(html).toContain('href="/my-work/leave"');
    expect(html).not.toContain('href="/hr/people"');
  });

  it('keeps the record of who left, with nothing to change but to put them back', async () => {
    const html = await one(sheet({ active: false, leftOn: '2026-11-30' }));
    expect(html).toContain('Left on 30-11-2026');
    expect(html).not.toContain('Change details');
    expect(html).not.toContain('More about');
  });

  it('is not there when it is not the reader’s to see, and says so when it did not load', async () => {
    actions.readPersonFigures.mockReturnValue(refused('employee_missing'));
    actions.getEmployee.mockReturnValue(refused('employee_missing'));
    const open = (id = PERSON) => PersonPage({ params: Promise.resolve({ id }) });
    await expect(open()).rejects.toThrow('not found');
    await expect(open('not-an-id')).rejects.toThrow('not found');
    actions.getEmployee.mockReturnValue(refused());
    expect(await pageMarkup(await open())).toContain("This person's record did not load");
    actions.getEmployee.mockReturnValue(ok(sheet()));
    actions.readPersonFigures.mockReturnValue(refused());
    const html = await pageMarkup(await open());
    expect(html).toContain('The month at work and the incentives did not load');
    expect(html).toContain('Leave asked for');
  });
});

describe('leaving and coming back', () => {
  const ASK = 'Ask for leave for them';
  const BACK = 'Put back on the list';
  const LEFT = { active: false, leftOn: '2026-11-30' };
  const LEAVES = { leftOn: '2027-01-31' };

  it('offers HR Mark as left and leave for a person on the staff, one with no sign-in included', async () => {
    const html = await one(sheet());
    expect(html).toContain('Mark as left');
    expect(html).toContain(ASK);
    expect(html).not.toContain(BACK);
    expect(html).not.toMatch(/Leaves on|Left on/);
  });

  it('offers HR to put back on the list one who left, and nothing else', async () => {
    const html = await one(sheet(LEFT));
    expect(html).toContain(BACK);
    expect(html).not.toContain('Mark as left');
    expect(html).not.toContain(ASK);
    expect(actions.readEmployeeLeaving).not.toHaveBeenCalled();
  });

  it('shows a last day still to come, with another day and Take it back for HR alone', async () => {
    const html = await one(sheet(LEAVES));
    expect(html).toContain('Leaves on 31-01-2027');
    expect(html).toContain('Until that day is over they work as before.');
    expect(html).toContain('Take it back');
    expect(html).toContain('Change last day');
    expect(html).toContain(ASK);
    expect(html).not.toContain('Mark as left');
    expect(html).not.toContain(BACK);
    as(LEAD);
    const reader = await one(sheet(LEAVES));
    expect(reader).toContain('Leaves on 31-01-2027');
    expect(reader).not.toContain('Take it back');
    expect(reader).not.toContain('Change last day');
  });

  it('offers neither to anyone else, and asks nothing about it', async () => {
    as(LEAD);
    for (const over of [{}, LEFT]) {
      const html = await one(sheet({ ...over, userId: newId() }));
      expect(html).not.toContain('Mark as left');
      expect(html).not.toContain(BACK);
    }
    expect(actions.readEmployeeLeaving).not.toHaveBeenCalled();
    expect(actions.readPersonStanding).not.toHaveBeenCalled();
  });

  it('says for HR what still stands in the name of who left, and of nobody at work', async () => {
    const user = newId();
    actions.readPersonStanding.mockReturnValue(
      ok({ ...NOTHING, openLeads: null, leaveToDecide: [{ entityId: 3, count: 2 }] }),
    );
    const html = await one(sheet({ ...LEFT, userId: user }));
    expect(actions.readPersonStanding).toHaveBeenCalledWith({ userId: user });
    expect(html).toContain('Still in the name of Mohan Lal');
    expect(html).toContain('2 leave decisions to make');
    expect(html).toContain('Agro Solar Hub');
    expect(html).toContain('An Executive also sees what is not shown here');
    expect(await one(sheet({ userId: user }))).not.toContain('Still in the name of');
  });

  it('says that what stands in their name did not load, and shows the person all the same', async () => {
    actions.readPersonStanding.mockReturnValue(refused());
    const html = await one(sheet({ ...LEFT, userId: newId() }));
    expect(html).toContain('role="alert"');
    expect(html).toContain(BACK);
    expect(html).toContain('Leave asked for');
  });
});

const leave = (over: Partial<LeaveRequestRowDto>): LeaveRequestRowDto => ({
  id: newId(),
  entityId: 1,
  employeeId: PERSON,
  employeeName: 'Mohan Lal',
  leaveTypeId: CASUAL.id,
  leaveTypeName: 'Casual',
  fromDate: '2026-12-07',
  toDate: '2026-12-09',
  days: 3,
  note: 'A wedding',
  state: 'approved',
  decidedAt: '2026-12-01T06:00:00.000Z',
  decisionNote: 'Fine',
  withdrawnAt: null,
  withdrawReason: null,
  approvedToDate: null,
  canTakeBack: false,
  canCancel: false,
  ...over,
});
const CANCEL = /<button[^>]*aria-label="Cancel leave from 07-12-2026"/;
const TAKE_BACK = /<button[^>]*aria-label="Take back the leave from 07-12-2026"/;

describe("a leave on a person's page", () => {
  const withLeave = (over: Partial<LeaveRequestRowDto>, active = true) =>
    one({ ...sheet({ active }), requests: [leave(over)] });

  it('offers Cancel leave where the read says so, for a person who has left too', async () => {
    for (const active of [true, false]) {
      const html = await withLeave({ canCancel: true }, active);
      expect(html).toMatch(CANCEL);
      expect(html).not.toMatch(TAKE_BACK);
    }
  });

  it('offers Take back on a waiting one where the read says so', async () => {
    const html = await withLeave({ state: 'requested', canTakeBack: true });
    expect(html).toMatch(TAKE_BACK);
    expect(html).not.toMatch(CANCEL);
  });

  it('offers neither, and no column for them, to anyone else', async () => {
    const html = await withLeave({});
    expect(html).not.toMatch(CANCEL);
    expect(html).not.toMatch(TAKE_BACK);
    expect(html).not.toContain('What you can do');
  });

  it('keeps each date, and the days, on one line', async () => {
    const html = await withLeave({});
    expect(html).toContain('whitespace-nowrap">Mon 07-12-2026<');
    expect(html).toContain('whitespace-nowrap">Wed 09-12-2026<');
    expect(html).toContain('whitespace-nowrap tabular-nums">3 days<');
  });

  it('tells leave taken back while it waited from approved leave that was cancelled', async () => {
    expect(await withLeave({ state: 'cancelled' })).toContain('Taken back');
    const cancelled = await withLeave({
      state: 'cancelled',
      withdrawnAt: '2026-12-05T06:00:00.000Z',
      withdrawReason: 'The wedding moved',
      approvedToDate: '2026-12-09',
    });
    expect(cancelled).toContain('Cancelled');
    expect(cancelled).not.toContain('Taken back');
    expect(cancelled).toContain('05-12-2026. “The wedding moved”');
  });

  it('says of leave cut short to when it was, and why', async () => {
    expect(
      await withLeave({
        toDate: '2026-12-07',
        days: 1,
        withdrawnAt: '2026-12-05T06:00:00.000Z',
        withdrawReason: 'Back at work',
        approvedToDate: '2026-12-09',
      }),
    ).toContain('Ended early, it was to 09-12-2026. 05-12-2026. “Back at work”');
  });
});

describe('the form of a person', () => {
  const choices = {
    shifts: [{ id: newId(), name: 'Office' }],
    managers: [{ id: newId(), name: 'Meena Joshi', leave: true, claims: true }],
    people: [],
    decidesInPlace: [],
    hrSignIns: [],
  };
  const site = (name: string, archivedAt: string | null = null) => ({ name, archivedAt });
  beforeEach(() => {
    actions.getHrChoices.mockReturnValue(ok(choices));
    actions.listAttendanceSites.mockReturnValue(
      ok({ sites: [site('Head office'), site('Old store', '2026-01-01T00:00:00.000Z')] }),
    );
  });
  const edit = async (read: EmployeeSheetDto) => {
    actions.getEmployee.mockReturnValue(ok(read));
    return pageMarkup(
      await EditPersonPage({
        params: Promise.resolve({ id: PERSON }),
        searchParams: Promise.resolve({ for: 'shift' }),
      }),
    );
  };

  it('asks of somebody new who they work under, their shift and where they check in', async () => {
    const html = await pageMarkup(await NewPersonPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('Add a person to the staff');
    expect(html).toContain('Choose a manager');
    expect(html).toContain('Choose a shift');
    expect(html).toContain('>Head office</option>');
    expect(html).not.toContain('Old store');
    expect(html).toContain('>Agro Solar Hub</option>');
  });

  it('keeps a shift since archived, a manager who left and an office written before', async () => {
    const html = await edit({
      ...sheet({ managerId: newId(), shiftId: newId(), office: 'Sikar road' }),
      managerName: 'Suresh Verma',
      shift: {
        id: newId(),
        entityId: 1,
        name: 'Night',
        startTime: '20:00',
        endTime: '04:00',
        lunchMinutes: 30,
        graceMinutes: 10,
        weeklyOffDays: [7],
        archivedAt: '2026-01-01T00:00:00.000Z',
      } as unknown as EmployeeSheetDto['shift'],
    });
    expect(html).toMatch(/selected="">Suresh Verma \(has left\)/);
    expect(html).toMatch(/selected="">Night \(archived\)/);
    expect(html).toMatch(/selected="">Sikar road \(as written before\)/);
  });

  it('opens with the sign-in the salary sheet leads to, on a record that has none and a new one', async () => {
    const signIn = { id: newId(), name: 'Gopal Saini' };
    actions.getHrChoices.mockReturnValue(ok({ ...choices, people: [signIn] }));
    actions.getEmployee.mockReturnValue(ok(sheet()));
    const query = { for: 'sign-in', 'sign-in': signIn.id };
    const linked = await pageMarkup(
      await EditPersonPage({
        params: Promise.resolve({ id: PERSON }),
        searchParams: Promise.resolve(query),
      }),
    );
    expect(linked).toMatch(/selected="">Gopal Saini</);
    expect(linked).toContain('value="Mohan Lal"');
    expect(linked).toContain('days of a month whose salary sheet is not made yet are counted anew');
    const fresh = async (id: string) =>
      pageMarkup(await NewPersonPage({ searchParams: Promise.resolve({ 'sign-in': id }) }));
    expect(await fresh(signIn.id)).toMatch(/selected="">Gopal Saini</);
    expect(await fresh(signIn.id)).toContain('value="Gopal Saini"');
    // One the company does not offer is not chosen.
    expect(await fresh(newId())).toMatch(/selected="">No sign-in</);
  });

  it('is HR’s alone, and of nobody who has left', async () => {
    await expect(edit(sheet({ active: false }))).rejects.toThrow('not found');
    as(LEAD);
    await expect(NewPersonPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('not found');
    await expect(edit(sheet())).rejects.toThrow('not found');
  });

  it('says so when what it offers did not load', async () => {
    actions.getHrChoices.mockReturnValue(refused());
    expect(await pageMarkup(await NewPersonPage({ searchParams: Promise.resolve({}) }))).toContain(
      'The managers, shifts and offices of this company did not load.',
    );
  });
});
