import type {
  AttendanceSiteDto,
  HolidayDto,
  IncentiveRuleDto,
  LeaveTypeDto,
  ShiftDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { HolidaysScreen } from './holidays-screen';
import { IncentiveRuleForm } from './incentive-rule-form';
import { IncentiveRulesScreen, type RuleOfMeasure } from './incentive-rules-screen';
import { LeaveTypesScreen } from './leave-types-screen';
import { OfficesScreen } from './offices-screen';
import { ShiftsScreen } from './shifts-screen';

const address = vi.hoisted(() => ({ search: '' }));
vi.mock('../../actions/hr', () => ({
  countShiftPeople: vi.fn(),
  listHolidays: vi.fn(),
  listLeaveTypes: vi.fn(),
  listShifts: vi.fn(),
  setHoliday: vi.fn(),
  setLeaveType: vi.fn(),
  setShift: vi.fn(),
}));
vi.mock('../../actions/attendance', () => ({
  listAttendanceSites: vi.fn(),
  setAttendanceSite: vi.fn(),
}));
vi.mock('../../actions/incentives', () => ({
  archiveIncentiveRule: vi.fn(),
  publishIncentiveRule: vi.fn(),
  resumeIncentiveRule: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/hr/shifts',
  useSearchParams: () => new URLSearchParams(address.search),
}));

// HR's five settings pages, rendered with the catalogue: what each row says and which buttons it
// has, for a viewer whose request covers every company and for one who views a single one. Every
// name, hour, place and rate is a test value.

function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

/** The words of a page, without its marks. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ');
/** The page's own name, which a form's page has too. */
const title = (html: string) => /<h1[^>]*>([^<]*)</.exec(html)?.[1];
const named = (label: string) => `aria-label="${label}"`;

beforeEach(() => {
  address.search = '';
});

const GROUP = { id: null, name: 'All companies' };
const ONE = { id: 1, name: 'One' };
const TWO = { id: 2, name: 'Two' };

const READ_AT = '2026-06-01T04:00:00.000Z';
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const shift = (over: Partial<ShiftDto>): ShiftDto => ({
  id: id(1),
  entityId: null,
  name: 'Shared hours',
  startTime: '09:00',
  endTime: '17:00',
  lunchMinutes: 30,
  graceMinutes: 5,
  weeklyOffDays: [7],
  archived: false,
  updatedAt: READ_AT,
  ...over,
});

const shifts = (over: Partial<Parameters<typeof ShiftsScreen>[0]> = {}) =>
  render(
    <ShiftsScreen
      initial={{ shifts: [shift({}), shift({ id: id(2), entityId: 1, name: 'Own hours' })] }}
      people={{
        shifts: [
          { shiftId: id(1), people: 3 },
          { shiftId: id(2), people: 0 },
        ],
        withoutShift: 2,
      }}
      companies={[GROUP, ONE, TWO]}
      coversGroup
      canChooseAll={false}
      start={{
        startTime: '09:30',
        endTime: '18:00',
        lunchMinutes: 30,
        graceMinutes: 10,
      }}
      {...over}
    />,
  );

describe('Shifts', () => {
  it('names each shift, how many work it and who has none', () => {
    const page = words(shifts());
    expect(page).toContain('09:00 to 17:00');
    expect(page).toContain('3 people');
    expect(page).toContain('Nobody');
    expect(page).toContain('2 people have no shift.');
  });

  it('gives every row its buttons to who covers all companies', () => {
    const html = shifts();
    for (const name of ['Shared hours', 'Own hours']) {
      expect(html).toContain(named(`Change ${name}`));
      expect(html).toContain(named(`Actions for ${name}`));
    }
  });

  it('gives a shared shift no button to who views one company, and says why', () => {
    const html = shifts({ companies: [ONE], coversGroup: false, canChooseAll: true });
    expect(html).not.toContain(named('Change Shared hours'));
    expect(html).toContain(named('Change Own hours'));
    expect(words(html)).toContain('change only with All companies chosen at the top');
    const own = shifts({ companies: [ONE], coversGroup: false, canChooseAll: false });
    expect(words(own)).toContain('Ask an Executive.');
  });

  it('opens no form by a kept address for a shift that may not be changed (finding 6)', () => {
    address.search = `change=${id(1)}`;
    expect(title(shifts())).toBe('Change Shared hours');
    expect(title(shifts({ companies: [ONE], coversGroup: false }))).toBe('Shifts');
    // Their own row's still opens.
    address.search = `change=${id(2)}`;
    expect(title(shifts({ companies: [ONE], coversGroup: false }))).toBe('Change Own hours');
  });

  it('says a count that failed as one, never as nobody', () => {
    const page = words(shifts({ people: undefined }));
    expect(page).toContain('Could not be counted');
    expect(page).not.toContain('Nobody');
    expect(page).not.toContain('no shift.');
  });

  it('tells no shift at all from none in use', () => {
    expect(words(shifts({ initial: { shifts: [] } }))).toContain('No shift is set up yet');
    const none = words(shifts({ initial: { shifts: [shift({ archived: true })] } }));
    expect(none).toContain('No shift is in use');
    expect(none).toContain('Not in use');
  });
});

const type = (over: Partial<LeaveTypeDto>): LeaveTypeDto => ({
  id: id(11),
  entityId: null,
  name: 'Shared kind',
  daysPerYear: 1,
  carriesForward: false,
  paid: true,
  archived: false,
  updatedAt: READ_AT,
  ...over,
});

const types = (coversGroup: boolean, leaveTypes: LeaveTypeDto[]) =>
  render(
    <LeaveTypesScreen
      initial={{ leaveTypes }}
      companies={coversGroup ? [GROUP, ONE] : [ONE]}
      coversGroup={coversGroup}
      canChooseAll={!coversGroup}
    />,
  );

describe('Kinds of leave', () => {
  const both = [
    type({}),
    type({ id: id(12), entityId: 1, name: 'Own kind', daysPerYear: 7.5, paid: false }),
  ];

  it('says paid or unpaid, and the days as people write them', () => {
    const page = words(types(true, both));
    expect(page).toContain('1 day');
    expect(page).toContain('7.5 days');
    expect(page).toContain('Paid');
    expect(page).toContain('Unpaid');
    expect(page).toContain('Unused days do not carry over');
  });

  it('gives a shared kind its buttons only to who covers all companies', () => {
    expect(types(true, both)).toContain(named('Change Shared kind'));
    const one = types(false, both);
    expect(one).not.toContain(named('Change Shared kind'));
    expect(one).toContain(named('Change Own kind'));
  });

  it('opens no form by a kept address for a kind that may not be changed (finding 6)', () => {
    address.search = `change=${id(11)}`;
    expect(title(types(true, both))).toBe('Change Shared kind');
    expect(title(types(false, both))).toBe('Kinds of leave');
  });

  it('is said by its new name when its name is taken (finding 10)', () => {
    expect(en.errors.leave_type_name_taken).toContain('kind of leave');
    expect(en.errors.leave_type_name_taken).not.toContain('leave type');
  });
});

const holiday = (date: string, name: string, entityId: number | null = null): HolidayDto => ({
  id: id(Number(date.replaceAll('-', '')) + (entityId ?? 0)),
  entityId,
  date,
  name,
  updatedAt: READ_AT,
});

const holidays = (list: HolidayDto[], over: Partial<Parameters<typeof HolidaysScreen>[0]> = {}) =>
  render(
    <HolidaysScreen
      initial={{ holidays: list }}
      year={2026}
      now="2026-06-15T04:00:00.000Z"
      companies={[GROUP, ONE, TWO]}
      coversGroup
      canChooseAll={false}
      {...over}
    />,
  );

describe('Holidays', () => {
  const list = [
    holiday('2026-01-05', 'Past day'),
    holiday('2026-08-20', 'Later day', 1),
    holiday('2026-07-03', 'Next day', 2),
  ];

  it('says the next one first, whose it is, and keeps the past ones folded', () => {
    const page = words(holidays(list));
    expect(page).toContain('Next: Next day for Two, Friday 03-07-2026');
    expect(page.indexOf('Fri 03-07-2026')).toBeLessThan(page.indexOf('Thu 20-08-2026'));
    expect(page).toContain('Earlier this year 1');
    expect(holidays(list)).toContain('<details');
  });

  it('says it when today is one, and when none is left', () => {
    expect(words(holidays([holiday('2026-06-15', 'This day')]))).toContain('Today: This day');
    expect(words(holidays([holiday('2026-01-05', 'Past day')]))).toContain(
      'No holiday is left this year.',
    );
  });

  it('shows another year as one list with no next day', () => {
    const page = words(holidays([holiday('2027-01-05', 'Far day')], { year: 2027 }));
    expect(page).not.toContain('Next:');
    expect(page).not.toContain('Earlier this year');
    expect(page).toContain('Tue 05-01-2027');
  });

  it('gives a holiday of all companies its buttons only to who covers them', () => {
    const shared = [holiday('2026-08-20', 'Shared day')];
    expect(holidays(shared)).toContain(named('Rename Shared day'));
    const one = holidays(shared, { companies: [ONE], coversGroup: false, canChooseAll: true });
    expect(one).not.toContain(named('Rename Shared day'));
    expect(words(one)).toContain('change only with All companies chosen at the top');
  });

  it('opens no form by a kept address for a holiday that may not be changed (finding 6)', () => {
    const shared = holiday('2026-08-20', 'Shared day');
    address.search = `change=${shared.id ?? ''}`;
    expect(title(holidays([shared]))).toBe('Rename Shared day');
    expect(title(holidays([shared], { companies: [ONE], coversGroup: false }))).toBe('Holidays');
  });

  it('asks for the first one of an empty year', () => {
    expect(words(holidays([]))).toContain('No holiday is set for 2026');
  });
});

const site = (over: Partial<AttendanceSiteDto>): AttendanceSiteDto => ({
  id: id(31),
  entityId: 1,
  name: 'Test office',
  kind: 'office',
  lat: 12.5,
  lng: 77.25,
  radiusM: 150,
  archivedAt: null,
  updatedAt: READ_AT,
  ...over,
});

const offices = (sites: AttendanceSiteDto[], companies = [ONE, TWO]) =>
  render(<OfficesScreen company={ONE} companies={companies} sites={sites} defaultRadius={200} />);

describe('Offices', () => {
  it('names each office, its kind and how far from it a check-in counts', () => {
    const html = offices([site({}), site({ id: id(32), name: 'Test hub', kind: 'hub' })]);
    expect(words(html)).toContain('150 metres');
    expect(words(html)).toContain('Hub');
    expect(html).toContain(named('Change Test office'));
    expect(html).toContain(named('Actions for Test hub'));
    expect(words(html)).not.toContain('waits for review');
  });

  it('says that every check-in waits while none is in use', () => {
    expect(words(offices([]))).toContain('No office is set, so every office check-in waits');
    const out = words(offices([site({ archivedAt: '2026-01-01T00:00:00.000Z' })]));
    expect(out).toContain('No office is in use, so every office check-in waits');
    expect(out).toContain('Not in use');
  });

  it('has a tab for each company, and none for the only one', () => {
    expect(offices([])).toContain('href="/hr/offices?company=2"');
    expect(offices([], [ONE])).not.toContain('company=2');
  });
});

const rule = (over: Partial<IncentiveRuleDto>): IncentiveRuleDto => ({
  id: id(41),
  entityId: 1,
  roleKey: 'accounts',
  metric: 'orders',
  version: 1,
  effectiveFrom: '2026-04',
  archived: false,
  mode: 'stepped',
  releaseOn: 'order_paid',
  slabs: [
    { fromPct: '100.00', perUnit: '750.00' },
    { fromPct: '80.00', perUnit: '500.00' },
  ],
  ...over,
});

const measure = (over: Partial<RuleOfMeasure>): RuleOfMeasure => ({
  metric: 'orders',
  inForce: null,
  coming: [],
  earlier: [],
  neverBegan: [],
  newest: rule({}),
  ...over,
});

const rules = (measures: RuleOfMeasure[], opensTargets = false) =>
  render(
    <IncentiveRulesScreen
      company={ONE}
      companies={[ONE, TWO]}
      roles={measures.length === 0 ? [] : [{ roleKey: 'accounts', name: 'Accounts', measures }]}
      effects={{}}
      months={['2026-06', '2026-07']}
      opensTargets={opensTargets}
    />,
  );

const stop = rule({
  id: id(42),
  archived: true,
  mode: null,
  releaseOn: null,
  slabs: [],
  effectiveFrom: '2026-05',
});

describe('Incentive rules', () => {
  it('reads the rule in force as sentences, its lowest level first', () => {
    const page = words(rules([measure({ inForce: rule({}) })]));
    expect(page).toContain('In force Since April 2026');
    expect(page).toContain(
      'From 80 % of the target, ₹500.00 for each order From 100 % of the target, ₹750.00 for each order',
    );
    expect(page).toContain('Those below the first level pay nothing.');
    expect(page).toContain('Paid out once the order is paid in full.');
  });

  it('says a stop, what comes and what never began', () => {
    const html = rules([
      measure({
        inForce: stop,
        coming: [rule({ id: id(43), effectiveFrom: '2026-08' })],
        newest: rule({ id: id(43), effectiveFrom: '2026-08' }),
        neverBegan: [rule({ id: id(44), effectiveFrom: '2026-07' })],
      }),
    ]);
    const page = words(html);
    expect(page).toContain('Stopped Since May 2026');
    expect(page).toContain('Coming From August 2026');
    expect(page).toContain('Earlier versions 1 Replaced before it began');
    expect(html).toContain(`href="/hr/incentive-rules/new?company=1&amp;from=${id(43)}"`);
  });

  it('has nothing to change or stop once a rule is stopped and none comes', () => {
    const html = rules([measure({ inForce: stop, newest: stop })]);
    expect(html).not.toContain(named('Change Orders for Accounts'));
    expect(html).not.toContain(named('Actions for Orders for Accounts'));
  });

  it('takes back a stop to come before the rule has begun, which has nothing to change', () => {
    const coming = { ...stop, effectiveFrom: '2026-07' };
    const html = rules([measure({ coming: [coming], newest: coming })]);
    expect(html).not.toContain(named('Change Orders for Accounts'));
    expect(html).toContain(named('Actions for Orders for Accounts'));
  });

  it('links to the targets only for who may open them', () => {
    expect(rules([measure({ inForce: rule({}) })], true)).toContain('href="/targets"');
    expect(rules([measure({ inForce: rule({}) })])).not.toContain('href="/targets"');
  });

  it('says that nobody earns while no rule is set', () => {
    expect(words(rules([]))).toContain('No incentive rule is set for One');
  });
});

const form = (from: IncentiveRuleDto | undefined) =>
  render(
    <IncentiveRuleForm
      company={ONE}
      from={from}
      roleNames={{ accounts: 'Accounts' }}
      effects={{
        'accounts orders': [
          {
            from: '2026-06',
            replaces: { month: '2026-04', stops: false },
            neverBegin: [{ month: '2026-09', stops: false }],
          },
        ],
      }}
      newest={{ 'accounts orders': 2 }}
      months={['2026-06', '2026-07']}
    />,
  );

describe('a new incentive rule', () => {
  it('starts with nothing chosen but this month', () => {
    const html = form(undefined);
    expect(html).not.toContain('checked=""');
    expect(html).toMatch(/<option[^>]*selected=""[^>]*>June 2026, this month</);
    expect(words(html)).toContain('once every choice above is made');
  });

  it('starts from a rule with its values, reads it back and says what it does to the others', () => {
    const page = words(form(rule({})));
    expect(page).toContain('Accounts, from June 2026');
    expect(page).toContain('It takes the place of the rule from April 2026.');
    expect(page).toContain('The rule coming in September 2026 will then never begin.');
  });

  it('offers no payment to wait for where none can come, and says why', () => {
    const html = form(rule({ metric: 'calls', releaseOn: 'month_confirmed' }));
    expect(html).not.toContain('name="rule-release"');
    expect(words(html)).toContain('can release only orders and kW');
  });
});
