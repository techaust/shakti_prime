import {
  newId,
  type PermissionGrant,
  type SalarySheetCheckDto,
  type SalarySheetCheckLineDto,
  type SalarySheetDto,
} from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../../messages/en.json';
import { pageMarkup } from '../../../../screens/render-page';

// Salary sheets and one month of them, drawn from stand-in answers: the month due and those before
// it, what to look at first by name, the month person by person, and the versions with their files.
// The reads are proved on the database (`salary-sheets` of the domain's suite).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  listSalarySheets: vi.fn(),
  checkSalarySheetMonth: vi.fn(),
  listSalarySheetVersions: vi.fn(),
  readSalarySheetElsewhere: vi.fn(),
  issueSalarySheet: vi.fn(),
  makeSalarySheetFile: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  usePathname: () => '/hr/salary-sheets',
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
vi.mock('../../../../actions/salary-sheets', () => actions);

const { default: SalarySheetsPage } = await import('./page');
const { default: SalarySheetMonthPage } = await import('./[month]/page');

const HR: PermissionGrant[] = [
  { key: 'hr.export', scope: 'all' },
  { key: 'hr.attendance.record', scope: 'own' },
  { key: 'hr.employee.write', scope: 'all' },
  { key: 'hr.attendance.read', scope: 'all' },
  { key: 'hr.attendance.manage', scope: 'all' },
  { key: 'hr.leave.approve', scope: 'entity' },
];
const as = (permissions: PermissionGrant[], entityIds = [1, 3]) => {
  caller.principal = { id: newId(), kind: 'user', entityIds, permissions };
};
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const refused = () => Promise.resolve({ ok: false, error: 'internal' });

const list = async (query: Record<string, string> = {}) =>
  pageMarkup(await SalarySheetsPage({ searchParams: Promise.resolve(query) }));
const month = async (query: Record<string, string> = {}, of = '2026-11') =>
  pageMarkup(
    await SalarySheetMonthPage({
      params: Promise.resolve({ month: of }),
      searchParams: Promise.resolve(query),
    }),
  );

const sheet = (over: Partial<SalarySheetDto> = {}): SalarySheetDto => ({
  id: newId(),
  entityId: 1,
  month: '2026-10',
  version: 1,
  reason: null,
  peopleCount: 12,
  fileStored: true,
  madeAt: '2026-11-02T06:00:00.000Z',
  madeByName: 'Ritu Verma',
  ...over,
});
const line = (over: Partial<SalarySheetCheckLineDto> = {}): SalarySheetCheckLineDto => ({
  employeeId: newId(),
  name: 'Arjun Singh',
  office: 'Jaipur office',
  joinedOn: null,
  leftOn: null,
  hasShift: true,
  employed: true,
  scheduledDays: 24,
  daysPresent: 22.5,
  lateDays: 2,
  halfDays: 1,
  absentDays: 0,
  paidLeaveDays: 1,
  unpaidLeaveDays: 0,
  holidays: 1,
  weeklyOffDays: 5,
  undecidedDays: 0,
  dayOffWorkedDays: 0,
  extraMinutes: 340,
  incentiveAmount: '3620.00',
  claimCount: 0,
  reimbursedAmount: '0.00',
  changed: true,
  claimMonths: [],
  ...over,
});
const check = (over: Partial<SalarySheetCheckDto> = {}): SalarySheetCheckDto => ({
  entityId: 1,
  month: '2026-11',
  currentVersion: 0,
  monthOver: true,
  peopleCount: 2,
  changedCount: 0,
  totals: { incentives: '3620.00', claims: '3280.00' },
  figures: 'x'.repeat(43),
  warnings: {
    undecidedPeople: 0,
    noShiftPeople: 0,
    waitingPeople: 0,
    waitingRegularisations: 0,
    leaveAskedPeople: 0,
    neverInPeople: 0,
    payeesNotOnStaff: [],
    undecided: [],
    noShift: [],
    waiting: [],
    leaveAsked: [],
    neverIn: [],
  },
  lines: [
    line(),
    line({
      name: 'Vikram Yadav',
      halfDays: 0,
      paidLeaveDays: 0,
      extraMinutes: 60,
      incentiveAmount: '0.00',
      claimCount: 2,
      reimbursedAmount: '3280.00',
    }),
  ],
  nextCursor: null,
  ...over,
});
const waits: SalarySheetCheckDto['warnings'] = {
  undecidedPeople: 1,
  noShiftPeople: 1,
  waitingPeople: 1,
  waitingRegularisations: 1,
  leaveAskedPeople: 1,
  neverInPeople: 0,
  payeesNotOnStaff: [{ userId: newId(), name: 'Gopal Saini', employeeId: null }],
  undecided: [{ employeeId: newId(), name: 'Lata Soni', counted: false, forOthers: false }],
  noShift: [{ employeeId: newId(), name: 'Sunil Kumawat' }],
  waiting: [{ employeeId: newId(), name: 'Arjun Singh', forOthers: false }],
  leaveAsked: [{ employeeId: newId(), name: 'Pooja Sharma', forOthers: false }],
  neverIn: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  as(HR);
  actions.listSalarySheets.mockReturnValue(
    ok({
      items: [
        { month: '2026-11', current: null },
        { month: '2026-10', current: sheet() },
        { month: '2026-09', current: null },
      ],
      nextCursor: null,
    }),
  );
  actions.checkSalarySheetMonth.mockReturnValue(ok(check()));
  actions.listSalarySheetVersions.mockReturnValue(ok({ month: '2026-11', versions: [] }));
  actions.readSalarySheetElsewhere.mockReturnValue(ok({ count: 0, people: [] }));
});

describe('the salary sheets of a company', () => {
  it('opens on the month due with its state, then the months before it', async () => {
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ warnings: waits })));
    const html = await list();
    expect(html).toContain('November 2026');
    expect(html).toContain('5 things to look at first');
    expect(html).toContain('href="/hr/salary-sheets/2026-11"');
    expect(html).toContain('Check the month');
    expect(html).toContain('Earlier months');
    expect(html).toMatch(/Version 1, (<span[^>]*>)?02-11-2026/);
    expect(html).toContain('Open September 2026');
  });

  it('downloads a sheet that is made, and says who changed since', async () => {
    const current = sheet({ month: '2026-11', entityId: 3 });
    actions.listSalarySheets.mockReturnValue(
      ok({ items: [{ month: '2026-11', current }], nextCursor: null }),
    );
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ currentVersion: 1 })));
    const holds = await list({ company: '3' });
    expect(actions.listSalarySheets).toHaveBeenCalledWith({ entityId: 3 });
    expect(holds).toContain(`/hr/salary-sheets/2026-11/file?company=3&sheet=${current.id}`);
    expect(holds).toContain('href="/hr/salary-sheets/2026-11?company=3"');
    expect(holds).not.toContain('Check the month');
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(check({ currentVersion: 1, changedCount: 1 })),
    );
    const html = await list({ company: '3' });
    expect(html).toContain('Check the month');
    expect(html).not.toContain('/file?');
    expect(html).toContain('1 person has changed since it was made');
    expect(html).toContain('href="/hr/salary-sheets/2026-11?company=3"');
    expect(html).not.toContain('Earlier months');
  });

  it('keeps what is open beside a sheet that is made, and says when it could not be checked', async () => {
    const current = sheet({ month: '2026-11' });
    actions.listSalarySheets.mockReturnValue(
      ok({ items: [{ month: '2026-11', current }], nextCursor: null }),
    );
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(check({ currentVersion: 1, warnings: waits })),
    );
    const open = await list();
    expect(open).toContain('5 things to look at first');
    expect(open).toContain('/file?');
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ currentVersion: 1 })));
    expect(await list()).not.toContain('look at first');
    actions.checkSalarySheetMonth.mockReturnValue(refused());
    const unchecked = await list();
    expect(unchecked).toContain('It could not be checked whether anything has changed since.');
    expect(unchecked).toContain('/file?');
    actions.listSalarySheets.mockReturnValue(
      ok({ items: [{ month: '2026-11', current: null }], nextCursor: null }),
    );
    expect(await list()).toContain('What is still open could not be checked.');
  });

  it('shows a year of months, and a year more when asked', async () => {
    const year = (of: number) =>
      Array.from({ length: 12 }, (_, i) => ({
        month: `${String(of)}-${String(12 - i).padStart(2, '0')}`,
        current: null,
      }));
    actions.listSalarySheets.mockImplementation(({ cursor }: { cursor?: string }) =>
      cursor === undefined
        ? ok({ items: year(2025), nextCursor: 'a' })
        : ok({ items: year(2024), nextCursor: null }),
    );
    const first = await list();
    expect(actions.listSalarySheets).toHaveBeenCalledTimes(1);
    expect(first).toContain('January 2025');
    expect(first).toContain('href="/hr/salary-sheets?show=2"');
    const both = await list({ show: '2' });
    expect(both.indexOf('January 2025')).toBeLessThan(both.indexOf('December 2024'));
    expect(both).toContain('January 2024');
    expect(both).not.toContain('show=3');
  });

  it('says so with no month yet and when the read failed', async () => {
    actions.listSalarySheets.mockReturnValue(ok({ items: [], nextCursor: null }));
    expect(await list()).toContain('No month to show yet');
    actions.listSalarySheets.mockReturnValue(refused());
    expect(await list()).toContain('The salary sheets did not load');
  });

  it('is not found without the right, nor for a company of somebody else', async () => {
    await expect(list({ company: '2' })).rejects.toThrow('not found');
    as([{ key: 'hr.attendance.read', scope: 'all' }]);
    await expect(list()).rejects.toThrow('not found');
    await expect(month()).rejects.toThrow('not found');
  });
});

describe('a month of a company', () => {
  it('names what to look at first, each with the button that settles it', async () => {
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ warnings: waits })));
    const html = await month();
    expect(html).toContain('Shakti Supreme, 2 people.');
    expect(html).toContain('Not made yet');
    const [payee] = waits.payeesNotOnStaff;
    expect(html).toContain("No staff record is linked to Gopal Saini's sign-in");
    expect(html).toContain('An incentive was released to them this month');
    expect(html).toContain(`href="/hr/people/new?sign-in=${payee?.userId ?? ''}"`);
    expect(html).toContain('A correction Arjun Singh asked for waits');
    expect(html).toContain('href="/hr/attendance/team?view=decide"');
    expect(html).toContain('A check-in or check-out of Lata Soni waits to be looked at');
    expect(html).toContain('The day shows as not decided on the sheet.');
    expect(html).toContain('Leave Pooja Sharma asked for waits');
    expect(html).toContain('href="/hr/leave"');
    expect(html).toContain('Sunil Kumawat has no shift set');
    expect(html).toContain('Days they do not come are not counted as absent until a shift is set.');
    expect(html).toMatch(/href="\/hr\/people\/[0-9a-f-]+\/edit\?for=shift"/);
    expect(html).toContain('Make the sheet');
  });

  it('leads to the record that is there when the sign-in alone is missing on it', async () => {
    const [userId, employeeId] = [newId(), newId()];
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(
        check({
          warnings: {
            ...check().warnings,
            payeesNotOnStaff: [{ userId, employeeId, name: 'Gopal Saini' }],
          },
        }),
      ),
    );
    const html = await month();
    expect(html).toContain(`href="/hr/people/${employeeId}/edit?for=sign-in&sign-in=${userId}"`);
    expect(html).toContain('Link the sign-in of Gopal Saini');
    expect(html).not.toContain('/hr/people/new');
  });

  it('says of a check-out beside a counted day that the day counts as it stands', async () => {
    const [late] = waits.undecided;
    if (late === undefined) throw new Error('no name');
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(
        check({
          warnings: {
            ...check().warnings,
            undecidedPeople: 1,
            undecided: [{ ...late, counted: true }],
          },
        }),
      ),
    );
    const html = await month();
    expect(html).toContain('The day counts as it stands until it is decided.');
    expect(html).not.toContain('Nothing waits');
    expect(html).not.toContain('not decided on the sheet');
  });

  it('names who was not in once the whole month, with the way to their days', async () => {
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(
        check({
          warnings: {
            ...check().warnings,
            neverInPeople: 51,
            neverIn: [{ employeeId: newId(), name: 'Mohan Lal' }],
          },
        }),
      ),
    );
    const html = await month();
    expect(html).toContain('Mohan Lal did not check in once in the month');
    expect(html).toContain('Every working day counts as absent.');
    expect(html).toMatch(/view=month[^"]*month=2026-11/);
    expect(html).toContain('50 more people have something waiting.');
    expect(html).not.toContain('Nothing waits');
  });

  it('leaves what is the reader’s own to somebody else in HR, without a button', async () => {
    const mine = <T extends { forOthers: boolean }>(list: T[]): T[] =>
      list.map((p) => ({ ...p, forOthers: true }));
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(
        check({
          warnings: {
            ...waits,
            payeesNotOnStaff: [],
            noShiftPeople: 0,
            noShift: [],
            undecided: mine(waits.undecided).map((p) => ({ ...p, counted: false })),
            waiting: mine(waits.waiting),
            leaveAsked: mine(waits.leaveAsked),
          },
        }),
      ),
    );
    const html = await month();
    expect(html.split('Somebody else in HR decides it.')).toHaveLength(4);
    expect(html).not.toContain('view=decide');
    expect(html).not.toContain('href="/hr/leave"');
  });

  it('names who is on another company’s staff too, in one line', async () => {
    const people = ['Arjun Singh', 'Lata Soni', 'Pooja Sharma', 'Ravi Meena'].map((name) => ({
      employeeId: newId(),
      name,
    }));
    actions.readSalarySheetElsewhere.mockReturnValue(ok({ count: 5, people }));
    expect(await month()).toContain(
      'Arjun Singh, Lata Soni, Pooja Sharma and 2 more are on the staff of another company too: a day worked there counts as absent here.',
    );
    actions.readSalarySheetElsewhere.mockReturnValue(ok({ count: 1, people: people.slice(0, 1) }));
    expect(await month()).toContain('Arjun Singh is on the staff of another company too');
  });

  it('refuses a sheet in the words of what is to be settled first', () => {
    const { errors, salarySheet } = en;
    const refusal = errors.salary_sheet_payee_not_on_staff;
    expect(refusal).toContain('no staff record is linked');
    expect(refusal).toContain(`under ${salarySheet.look.title}`);
    expect(refusal).not.toMatch(/\bpaid\b|not on the staff list/);
    expect(salarySheet.look.payee).toContain('No staff record is linked');
  });

  it('gives a reader who settles nothing the names without a button', async () => {
    as([{ key: 'hr.export', scope: 'all' }]);
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ warnings: waits })));
    const html = await month();
    expect(html).toContain('Sunil Kumawat has no shift set');
    expect(html).not.toContain('/hr/people/');
    expect(html).not.toContain('/hr/attendance/team');
  });

  it('shows each person once, the rest of the figures under the name, and the total', async () => {
    const html = await month();
    expect(html).toContain('Nothing waits.');
    expect(html).toContain('24 working days, 2 late days, 1 holiday, 5 weekly days off');
    expect(html).toContain('1 half day, 1 day of paid leave');
    expect(html).toContain('5 h 40 min');
    expect(html).toContain('1 h<');
    expect(html).toContain('2 claims');
    expect(html).toContain('Incentives released');
    expect(html).not.toContain('>with ');
    expect(html).toContain('6 h 40 min');
    expect(html).toContain('No sheet is made for this month yet.');
    expect(html).not.toContain('Changed since');
  });

  it('says with which month a claim was paid when it is not the sheet’s own', async () => {
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(check({ lines: [line({ claimCount: 2, claimMonths: ['2026-08', '2026-09'] })] })),
    );
    expect(await month()).toContain('with August 2026, September 2026');
  });

  it('makes the next version when somebody changed, and keeps every version and its file', async () => {
    const first = sheet({ month: '2026-11', reason: null });
    const second = sheet({
      month: '2026-11',
      version: 2,
      reason: 'A correction was accepted',
      fileStored: false,
    });
    actions.listSalarySheetVersions.mockReturnValue(
      ok({ month: '2026-11', versions: [second, first] }),
    );
    actions.checkSalarySheetMonth.mockReturnValue(
      ok(check({ currentVersion: 2, changedCount: 1, lines: [line(), line({ changed: false })] })),
    );
    const html = await month({ company: '3' });
    expect(html).toContain('1 person has changed since version 2');
    expect(html).toContain('Changed since version 2');
    expect(html).toContain('Make version 3');
    expect(html).toContain('The file of version 2 was not stored');
    expect(html).toContain('Make the file of version 2 again');
    expect(html).toContain('A correction was accepted');
    expect(html).toContain('First version');
    expect(html).toContain(`/hr/salary-sheets/2026-11/file?company=3&sheet=${first.id}`);
  });

  it('makes no sheet of a month that still runs, nor when the figures did not load', async () => {
    actions.checkSalarySheetMonth.mockReturnValue(ok(check({ monthOver: false })));
    const running = await month();
    expect(running).toContain('November 2026 is not over yet');
    expect(running).not.toContain('Make the sheet');
    expect(running).toContain('Nothing waits.<');
    expect(running).not.toContain('The sheet can be made');
    actions.checkSalarySheetMonth.mockReturnValue(refused());
    const failed = await month();
    expect(failed).toContain("The month's figures did not load");
    expect(failed).toContain('Versions');
    expect(failed).not.toContain('Make the sheet');
    actions.checkSalarySheetMonth.mockReturnValue(ok(check()));
    actions.listSalarySheetVersions.mockReturnValue(refused());
    const versionless = await month();
    expect(versionless).toContain('The salary sheets did not load');
    expect(versionless).not.toContain('Make the sheet');
    await expect(month({}, '2026-13')).rejects.toThrow('not found');
  });
});
