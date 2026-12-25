import type { HolidayDto, IncentiveRuleDto, ShiftDto } from '@shakti/contracts';
import type * as Kit from '@shakti/ui';
import { toast } from '@shakti/ui';
import { isValidElement, type ReactElement, type ReactNode, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from '../screens/mount-hook';
import { unsavedParts } from '../screens/unsaved';
import { HolidayForm } from './holiday-form';
import { HolidaysScreen } from './holidays-screen';
import { IncentiveRuleForm } from './incentive-rule-form';
import { IncentiveRulesScreen, type RuleOfMeasure } from './incentive-rules-screen';
import { useBackToPlace, useFormAddress } from './setting-lists';
import { useChangeOfUse } from './setting-use';
import { ShiftForm } from './shift-form';

// What HR's five settings do when a button is pressed: what is read, what is sent, and what is said
// when somebody else was first (docs/runs/phase7/vs-settings-people.md, the review's findings).
// Every name, hour and rate is a test value. A sentence is its key with what it was given.

const actions = vi.hoisted(() => ({
  setHoliday: vi.fn(),
  setShift: vi.fn(),
  listHolidays: vi.fn(),
  publish: vi.fn(),
  archive: vi.fn(),
  resume: vi.fn(),
}));
vi.mock('../../actions/hr', () => ({
  countShiftPeople: vi.fn(),
  listHolidays: actions.listHolidays,
  setHoliday: actions.setHoliday,
  setShift: actions.setShift,
}));
vi.mock('../../actions/attendance', () => ({}));
vi.mock('../../actions/incentives', () => ({
  archiveIncentiveRule: actions.archive,
  publishIncentiveRule: actions.publish,
  resumeIncentiveRule: actions.resume,
}));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
const address = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(address.search),
}));
vi.mock('next-intl', () => {
  const say = (key: string, given?: object) =>
    given === undefined ? key : `${key} ${JSON.stringify(given)}`;
  return { useTranslations: () => Object.assign(say, { rich: say }) };
});
vi.mock('@shakti/ui', async (original) => ({
  ...(await original<typeof Kit>()),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../../i18n/use-error-words', () => ({ useErrorWords: () => (error: string) => error }));

type Props = Record<string, unknown>;

/** The parts of a drawn tree, its own and those handed to them, that `is` says yes to. */
function parts(node: unknown, is: (props: Props, type: unknown) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n: unknown) => parts(n, is));
  if (!isValidElement<Props>(node)) return [];
  const inside = Object.values(node.props).flatMap((value) => parts(value, is));
  return is(node.props, node.type) ? [node, ...inside] : inside;
}

/** The one part with these properties; it fails when there is none. */
function part(node: ReactNode, is: (props: Props, type: unknown) => boolean): Props {
  const [first] = parts(node, is);
  if (first === undefined) throw new Error('there is no such part');
  return first.props;
}
const press = (props: Props, name = 'onClick', given?: unknown) => {
  (props[name] as (given?: unknown) => void)(given);
};
const type = (props: Props, value: string) => {
  press(props, 'onChange', { currentTarget: { value } });
};

const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });
/** An answer that comes when the test lets it. */
function later<T>() {
  let answer: (result: ActionResult<T>) => void = () => undefined;
  const promise = new Promise<ActionResult<T>>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

afterEach(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.clearAllMocks();
  address.search = '';
});

const shift = (over: Partial<ShiftDto> = {}): ShiftDto => ({
  id: 'a',
  entityId: 1,
  name: 'Day',
  startTime: '09:00',
  endTime: '17:00',
  lunchMinutes: 30,
  graceMinutes: 5,
  weeklyOffDays: [7],
  archived: false,
  updatedAt: '2026-06-01T04:00:00.000Z',
  ...over,
});

describe('Take out of use and Use again (findings 1 and 4)', () => {
  const places = { ref: () => () => undefined, get: () => [] };
  const main: RefObject<HTMLElement | null> = { current: null };

  /** The hook over one page's rows, with the question as its properties. */
  async function page(
    rows: ShiftDto[],
    readRows: () => Promise<ActionResult<readonly ShiftDto[]>>,
  ) {
    const action = vi.fn((input: unknown): Promise<ActionResult<ShiftDto>> =>
      Promise.resolve(ok({ ...shift(), ...(input as Partial<ShiftDto>) })),
    );
    const shown = { rows: rows as readonly ShiftDto[] };
    function usePage() {
      const use = useChangeOfUse<ShiftDto>({
        action,
        idOf: (s) => s.id,
        inUse: (s) => !s.archived,
        whole: ({ updatedAt, ...s }, archived) => ({
          ...s,
          archived,
          expectedUpdatedAt: updatedAt,
        }),
        list: {
          readRows,
          show: (next) => {
            shown.rows = next;
          },
        },
        onSaved: () => undefined,
        places,
        main,
        backTo: () => undefined,
      });
      const row = (id: string) => shown.rows.find((s) => s.id === id) ?? shift();
      return {
        failure: use.failure,
        question: part(
          use.question(shown.rows, shown.rows, () => ''),
          (props) => 'onConfirm' in props,
        ),
        choose: (id: string) => {
          press(use.item(row(id), shown.rows), 'onSelect');
        },
      };
    }
    return { action, mounted: await mountHook(usePage, undefined) };
  }

  it('Use again reads the row first, and sends what another changed meanwhile', async () => {
    const old = shift({ archived: true });
    const now = { ...old, endTime: '16:22', updatedAt: '2026-06-01T05:00:00.000Z' };
    const read = vi.fn(() => Promise.resolve(ok([now])));
    const { action, mounted } = await page([old], read);
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0]?.[0]).toMatchObject({
      archived: false,
      endTime: '16:22',
      expectedUpdatedAt: now.updatedAt,
    });
    await mounted.leave();
  });

  it('Use again sends nothing when the row could not be read, and says why', async () => {
    const lost: ActionResult<never> = { ok: false, error: 'connection_lost' };
    const { action, mounted } = await page([shift({ archived: true })], () =>
      Promise.resolve(lost),
    );
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    expect(action).not.toHaveBeenCalled();
    expect(mounted.current().failure).toMatchObject({ error: 'connection_lost' });
    await mounted.leave();
  });

  it('Use again of a row another has brought back already sends nothing', async () => {
    const { action, mounted } = await page([shift({ archived: true })], () =>
      Promise.resolve(ok([shift()])),
    );
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    expect(action).not.toHaveBeenCalled();
    await mounted.leave();
  });

  it('the question reads the row as it opens, and a press before it is here waits for it', async () => {
    const answer = later<readonly ShiftDto[]>();
    const read = vi.fn(() => answer.promise);
    const { action, mounted } = await page([shift()], read);
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(mounted.current().question).toMatchObject({ open: true, pending: false });
    await mounted.act(() => {
      press(mounted.current().question, 'onConfirm');
    });
    expect(action).not.toHaveBeenCalled();
    expect(mounted.current().question.pending).toBe(true);
    await mounted.act(() => {
      answer.answer(ok([shift({ endTime: '16:11', updatedAt: '2026-06-01T05:00:00.000Z' })]));
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0]?.[0]).toMatchObject({
      archived: true,
      endTime: '16:11',
      expectedUpdatedAt: '2026-06-01T05:00:00.000Z',
    });
    await mounted.leave();
  });

  it('the question says that the row could not be read, and the next press reads it first', async () => {
    const answers: ActionResult<readonly ShiftDto[]>[] = [
      { ok: false, error: 'connection_lost' },
      ok([shift({ endTime: '16:11' })]),
    ];
    const { action, mounted } = await page([shift()], () =>
      Promise.resolve(answers.shift() ?? ok([])),
    );
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    expect(mounted.current().question).toMatchObject({ error: 'connection_lost', pending: false });
    await mounted.act(() => {
      press(mounted.current().question, 'onConfirm');
    });
    expect(action.mock.calls.map(([input]) => input)).toMatchObject([
      { archived: true, endTime: '16:11' },
    ]);
    await mounted.leave();
  });

  it('over another’s change says so in words for this button, and the next press goes by it (N5)', async () => {
    const now = shift({ endTime: '16:22', updatedAt: '2026-06-01T05:00:00.000Z' });
    const reads = [[shift()], [now]];
    const { action, mounted } = await page([shift()], () =>
      Promise.resolve(ok(reads.shift() ?? [])),
    );
    action.mockResolvedValueOnce({ ok: false, error: 'hr_setting_changed_meanwhile' });
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    const confirm = () =>
      mounted.act(() => {
        press(mounted.current().question, 'onConfirm');
      });
    await confirm();
    expect(mounted.current().question).toMatchObject({
      open: true,
      error: 'hr_setting_changed_press_again',
    });
    await confirm();
    expect(action.mock.calls.map(([input]) => input)).toMatchObject([
      { endTime: '17:00' },
      { endTime: '16:22', archived: true, expectedUpdatedAt: now.updatedAt },
    ]);
    await mounted.leave();
  });

  it('a question left before its row was read does not answer for the next one', async () => {
    const both = [shift(), shift({ id: 'b', name: 'Night' })];
    const first = later<readonly ShiftDto[]>();
    const second = later<readonly ShiftDto[]>();
    const reads = [first, second];
    const { action, mounted } = await page(both, () => (reads.shift() ?? second).promise);
    await mounted.act(() => {
      mounted.current().choose('a');
    });
    await mounted.act(() => {
      press(mounted.current().question, 'onOpenChange', false);
    });
    await mounted.act(() => {
      mounted.current().choose('b');
    });
    await mounted.act(() => {
      press(mounted.current().question, 'onConfirm');
    });
    await mounted.act(() => {
      first.answer(ok(both));
    });
    expect(action).not.toHaveBeenCalled();
    await mounted.act(() => {
      second.answer(ok(both));
    });
    expect(action.mock.calls.map(([input]) => input)).toMatchObject([{ id: 'b', archived: true }]);
    await mounted.leave();
  });
});

describe('a form’s place in the history (finding 13)', () => {
  /** The browser's history as far as a form's address uses it. */
  function stubHistory() {
    const entries: { state: unknown; url: string }[] = [{ state: null, url: '/hr/shifts' }];
    let at = 0;
    const history = {
      get state() {
        return entries[at]?.state;
      },
      pushState: (state: unknown, _: string, url: string) => {
        entries.splice(++at, entries.length, { state, url });
      },
      replaceState: (state: unknown, _: string, url: string) => {
        entries[at] = { state, url };
      },
      back: vi.fn(() => {
        at -= 1;
      }),
    };
    Object.assign(window, { history });
    return { history, urls: () => entries.slice(0, at + 1).map((e) => e.url) };
  }

  it('goes back to the list it was opened from, once, and then reads it', async () => {
    const page = await mountHook(() => useFormAddress('/hr/shifts'), undefined);
    const { history, urls } = stubHistory();
    page.current().change('a');
    expect(urls()).toEqual(['/hr/shifts', '/hr/shifts?change=a']);
    const held = { ask: vi.fn(), givenUp: false };
    unsavedParts.add(held);
    const then = vi.fn();
    page.current().close(then);
    page.current().close(then);
    expect(history.back).toHaveBeenCalledTimes(1);
    expect(urls()).toEqual(['/hr/shifts']);
    // The guard lets it go, as the form was saved or given up already.
    expect(held.givenUp).toBe(true);
    unsavedParts.delete(held);
    expect(then).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('popstate'));
    expect(then).toHaveBeenCalledTimes(1);
    await page.leave();
  });

  it('opened by its address, gives its place to the list', async () => {
    const page = await mountHook(() => useFormAddress('/hr/shifts'), undefined);
    const { history, urls } = stubHistory();
    page.current().close();
    expect(history.back).not.toHaveBeenCalled();
    expect(urls()).toEqual(['/hr/shifts']);
    await page.leave();
  });

  it('puts the focus on the row whichever way its form was left', async () => {
    const focus = vi.fn();
    const button = {
      isConnected: true,
      getClientRects: () => [1],
      focus,
    } as unknown as HTMLElement;
    const places = {
      ref: () => () => undefined,
      get: (name: string) => (name === 'a' ? [button] : []),
    };
    const main: RefObject<HTMLElement | null> = { current: null };
    const page = await mountHook(
      (form: string | null | undefined) => useBackToPlace(form, places, main),
      undefined,
    );
    expect(focus).not.toHaveBeenCalled();
    await page.render('a');
    await page.render(undefined);
    expect(focus).toHaveBeenCalledTimes(1);
    await page.leave();
  });
});

describe('a shift’s form', () => {
  const form = (given: ShiftDto) => ({
    shift: given,
    people: 3,
    companies: [{ id: 1, name: 'One' }],
    start: { startTime: '09:30', endTime: '18:00', lunchMinutes: 30, graceMinutes: 10 },
    back: { href: '/hr/shifts' as const, label: 'Shifts' },
    onClose: vi.fn(),
    onChangedMeanwhile: vi.fn(),
    onSaved: vi.fn(),
  });
  const box = (tree: ReactNode, id: string) =>
    part(part(tree, (props) => props.id === id).children as ReactNode, (p) => 'onChange' in p);
  const saysPastDays = (tree: ReactNode) =>
    parts(tree, (props) => props.detail === 'pastDays').length > 0;

  it('says that past days change for the hours, and not for lunch alone (finding 5)', async () => {
    const page = await mountHook(ShiftForm, form(shift()));
    await page.act(() => {
      type(box(page.current(), 'shift-lunch'), '45');
    });
    expect(saysPastDays(page.current())).toBe(false);
    await page.act(() => {
      type(box(page.current(), 'shift-end'), '16:00');
    });
    expect(saysPastDays(page.current())).toBe(true);
    await page.leave();
  });

  it('sends when its row was read, and still does once the list has a newer one (finding 9)', async () => {
    actions.setShift.mockResolvedValue({ ok: false, error: 'hr_setting_changed_meanwhile' });
    const given = form(shift());
    const page = await mountHook(ShiftForm, given);
    const save = () =>
      page.act(() => {
        press(
          part(page.current(), (props) => 'onSubmit' in props),
          'onSubmit',
        );
      });
    await save();
    expect(given.onChangedMeanwhile).toHaveBeenCalledTimes(1);
    expect(part(page.current(), (props) => 'onSubmit' in props).failure).toMatchObject({
      error: 'hr_setting_changed_meanwhile',
    });
    await page.render({ ...given, shift: shift({ updatedAt: '2026-06-02T04:00:00.000Z' }) });
    await save();
    expect(actions.setShift.mock.calls.map(([input]) => input as unknown)).toMatchObject([
      { expectedUpdatedAt: '2026-06-01T04:00:00.000Z' },
      { expectedUpdatedAt: '2026-06-01T04:00:00.000Z' },
    ]);
    await page.leave();
  });
});

describe('a year’s holidays entered one after the other (findings 2 and 12)', () => {
  const holiday = (date: string, name: string): HolidayDto => ({
    id: `${date} ${name}`,
    entityId: 1,
    date,
    name,
    updatedAt: '2026-06-01T04:00:00.000Z',
  });
  const given = (holidays: HolidayDto[]) => ({
    holiday: undefined,
    year: 2026,
    today: '2026-12-24',
    holidays,
    companies: [{ id: 1, name: 'One' }],
    back: { href: '/hr/holidays' as const, label: 'Holidays' },
    onClose: vi.fn(),
    onChangedMeanwhile: vi.fn(),
    onSaved: vi.fn(),
  });
  const save = (tree: ReactNode) => {
    press(
      part(tree, (props) => 'onSubmit' in props),
      'onSubmit',
    );
  };
  const sent = () => actions.setHoliday.mock.calls.map(([input]) => input as unknown);
  const date = (tree: ReactNode, day: string) => {
    press(
      part(tree, (props) => 'onValueChange' in props),
      'onValueChange',
      day,
    );
  };
  const name = (tree: ReactNode, value: string) => {
    type(
      part(part(tree, (props) => props.id === 'holiday-name').children as ReactNode, () => true),
      value,
    );
  };
  const notices = (tree: ReactNode) =>
    parts(tree, (props) => props.tone === 'plain').map(({ props }) => props.title);

  async function open(holidays: HolidayDto[] = []) {
    const page = await mountHook(HolidayForm, given(holidays));
    Object.assign(document, { getElementById: () => null });
    return page;
  }

  it('marks a day saved in another year than the list’s, and says it is one already', async () => {
    actions.listHolidays.mockResolvedValue(ok({ holidays: [] }));
    actions.setHoliday.mockImplementation((input: HolidayDto) =>
      Promise.resolve(ok({ ...input, id: 'first' })),
    );
    const page = await open();
    await page.act(() => {
      date(page.current(), '2027-01-14');
    });
    await page.act(() => {
      name(page.current(), 'Makar Sankranti');
    });
    expect(notices(page.current())).toEqual([]);
    await page.act(() => {
      press(part(page.current(), (props) => props.children === 'submitMore'));
    });
    expect(actions.setHoliday).toHaveBeenCalledTimes(1);
    // It stands on the calendar at once.
    const marks = part(page.current(), (props) => 'marks' in props).marks as Props;
    expect(Object.keys(marks)).toEqual(['2027-01-14']);
    await page.act(() => {
      date(page.current(), '2027-01-14');
    });
    expect(notices(page.current())).toEqual([expect.stringContaining('Makar Sankranti')]);
    await page.leave();
  });

  it('looks in the year of the day typed, however far, and whatever month is shown', async () => {
    actions.listHolidays.mockImplementation(({ year }: { year: number }) =>
      Promise.resolve(ok({ holidays: year === 2030 ? [holiday('2030-12-31', 'Last day')] : [] })),
    );
    const page = await open();
    await page.act(() => {
      date(page.current(), '2030-12-31');
    });
    expect(actions.listHolidays).toHaveBeenCalledWith({ year: 2030 });
    expect(notices(page.current())).toEqual([expect.stringContaining('Last day')]);
    // The month is stepped into another year: the day chosen is one already all the same.
    await page.act(() => {
      press(
        part(page.current(), (props) => 'onStep' in props),
        'onStep',
        '2027-03',
      );
    });
    expect(notices(page.current())).toEqual([expect.stringContaining('Last day')]);
    await page.leave();
  });

  it('reads a day again once another has set it, and the next save goes by that one (N4)', async () => {
    const theirs = holiday('2026-12-25', 'Theirs');
    actions.setHoliday.mockResolvedValue({ ok: false, error: 'holiday_changed_meanwhile' });
    actions.listHolidays.mockResolvedValue(ok({ holidays: [theirs] }));
    const page = await open();
    await page.act(() => {
      date(page.current(), '2026-12-25');
    });
    await page.act(() => {
      name(page.current(), 'Mine');
    });
    expect(notices(page.current())).toEqual([]);
    await page.act(() => {
      save(page.current());
    });
    expect(actions.listHolidays).toHaveBeenCalledWith({ year: 2026 });
    expect(notices(page.current())).toEqual([expect.stringContaining('Theirs')]);
    await page.act(() => {
      save(page.current());
    });
    expect(sent()).toEqual([
      { entityId: 1, date: '2026-12-25', name: 'Mine', expectedUpdatedAt: null },
      { entityId: 1, date: '2026-12-25', name: 'Mine', expectedUpdatedAt: theirs.updatedAt },
    ]);
    await page.leave();
  });

  it('a rename says when its holiday was read, and sends people back to the list (N4)', async () => {
    actions.setHoliday.mockResolvedValue({ ok: false, error: 'holiday_changed_meanwhile' });
    const old = holiday('2026-12-25', 'Old name');
    const props = { ...given([old]), holiday: old };
    const page = await mountHook(HolidayForm, props);
    Object.assign(document, { getElementById: () => null });
    await page.act(() => {
      name(page.current(), 'My name');
    });
    await page.act(() => {
      save(page.current());
    });
    expect(props.onChangedMeanwhile).toHaveBeenCalledTimes(1);
    expect(part(page.current(), (p) => 'onSubmit' in p).failure).toMatchObject({
      error: 'hr_setting_changed_meanwhile',
    });
    await page.render({ ...props, holiday: { ...old, updatedAt: '2026-06-02T04:00:00.000Z' } });
    await page.act(() => {
      save(page.current());
    });
    expect(sent()).toMatchObject([
      { expectedUpdatedAt: old.updatedAt },
      { expectedUpdatedAt: old.updatedAt },
    ]);
    await page.leave();
  });

  /** The page of the holidays, on no holiday saved in another year. */
  const list = (only: HolidayDto) =>
    mountHook(
      (props: Parameters<typeof HolidaysScreen>[0]) => {
        Object.assign(window.location, { hash: '' });
        return HolidaysScreen(props);
      },
      {
        initial: { holidays: [only] },
        year: 2026,
        now: '2026-12-24T04:00:00.000Z',
        companies: [{ id: 1, name: 'One' }],
        coversGroup: true,
        canChooseAll: false,
      },
    );

  it('a rename stays open, and says so, when another has removed its holiday (N4)', async () => {
    const old = holiday('2026-12-25', 'Old name');
    address.search = `change=${encodeURIComponent(old.id ?? '')}`;
    actions.listHolidays.mockResolvedValue(ok({ holidays: [] }));
    const page = await list(old);
    const form = () => part(page.current(), (props) => 'onChangedMeanwhile' in props);
    await vi.waitFor(() => page.act(form));
    await page.act(() => {
      press(form(), 'onChangedMeanwhile');
    });
    expect(form()).toMatchObject({ holiday: { name: 'Old name' }, holidays: [] });
    await page.leave();
  });

  it('a removal says when the holiday was read (N4)', async () => {
    const old = holiday('2026-12-25', 'Old name');
    const theirs = { ...old, name: 'Theirs', updatedAt: '2026-06-02T04:00:00.000Z' };
    const lists = [[old], [theirs]];
    actions.listHolidays.mockImplementation(() =>
      Promise.resolve(ok({ holidays: lists.shift() ?? [] })),
    );
    actions.setHoliday.mockResolvedValue({ ok: false, error: 'holiday_changed_meanwhile' });
    const page = await list(old);
    const [table] = parts(page.current(), (props) => 'buttons' in props);
    const buttons = (table?.props.buttons as (h: HolidayDto) => ReactNode)(old);
    const [remove] = part(buttons, (props) => 'items' in props).items as Props[];
    await page.act(() => {
      press(remove ?? {}, 'onSelect');
    });
    const question = () => part(page.current(), (props) => 'onConfirm' in props);
    await page.act(() => {
      press(question(), 'onConfirm');
    });
    expect(question()).toMatchObject({ open: true, error: 'holiday_changed_meanwhile' });
    expect(question().title).toContain('Theirs');
    await page.act(() => {
      press(question(), 'onConfirm');
    });
    expect(sent()).toMatchObject([
      { name: null, expectedUpdatedAt: old.updatedAt },
      { name: null, expectedUpdatedAt: theirs.updatedAt },
    ]);
    await page.leave();
  });

  it('says so when the year of the day typed cannot be read', async () => {
    actions.listHolidays.mockResolvedValue({ ok: false, error: 'validation_failed' });
    const page = await open([holiday('2026-12-25', 'This year')]);
    await page.act(() => {
      date(page.current(), '1990-01-01');
    });
    expect(notices(page.current())).toEqual([
      expect.stringContaining('dayNotRead {"year":"1990"}'),
    ]);
    await page.leave();
  });
});

const rule = (over: Partial<IncentiveRuleDto> = {}): IncentiveRuleDto => ({
  id: 'r1',
  entityId: 1,
  roleKey: 'accounts',
  metric: 'orders',
  version: 4,
  effectiveFrom: '2026-04',
  archived: false,
  mode: 'flat',
  releaseOn: 'order_paid',
  slabs: [{ fromPct: '80', perUnit: '500.00' }],
  ...over,
});
const stopFrom = (effectiveFrom: string, version = 5) =>
  rule({
    id: `stop ${effectiveFrom}`,
    archived: true,
    mode: null,
    releaseOn: null,
    slabs: [],
    effectiveFrom,
    version,
  });

describe('Stop and Do not stop (findings 3 and N1)', () => {
  const given = (over: Partial<RuleOfMeasure>) =>
    ({
      company: { id: 1, name: 'One' },
      companies: [{ id: 1, name: 'One' }],
      roles: [
        {
          roleKey: 'accounts',
          name: 'Accounts',
          measures: [
            {
              metric: 'orders',
              inForce: null,
              coming: [],
              earlier: [],
              neverBegan: [],
              newest: rule(),
              ...over,
            },
          ],
        },
      ],
      effects: {},
      months: ['2026-06', '2026-07'],
      opensTargets: false,
    }) as Parameters<typeof IncentiveRulesScreen>[0];
  /** What More offers for a measure, by drawing its part of the page. */
  async function more(over: Partial<RuleOfMeasure>) {
    const page = await mountHook(IncentiveRulesScreen, given(over));
    const [drawn] = parts(page.current(), (props) => 'onDoNotStop' in props);
    if (drawn === undefined) throw new Error('there is no measure');
    const row = await mountHook(drawn.type as (props: Props) => ReactNode, drawn.props);
    const menus = parts(row.current(), (props) => 'items' in props);
    return { page, items: menus.flatMap(({ props }) => props.items as Props[]) };
  }
  const ids = (items: Props[]) => items.map((item) => item.id);

  it('offers Stop for a rule that goes on, and for one that begins after a stop', async () => {
    expect(ids((await more({ inForce: rule() })).items)).toEqual(['stop']);
    const again = rule({ id: 'r3', effectiveFrom: '2026-09', version: 6 });
    const { items } = await more({
      inForce: rule(),
      coming: [stopFrom('2026-08'), again],
      newest: again,
    });
    expect(ids(items)).toEqual(['stop']);
  });

  it('takes back a stop to come, and says what is paid again, by its amount and month', async () => {
    const levels = [
      { fromPct: '80', perUnit: '450.00' },
      { fromPct: '100', perUnit: '600.00' },
    ];
    actions.resume.mockResolvedValue(
      ok({
        entityId: 1,
        rules: [
          rule({ version: 6, effectiveFrom: '2027-01' }),
          rule({ version: 7, effectiveFrom: '2027-02', slabs: levels }),
          stopFrom('2027-04', 8),
        ],
      }),
    );
    const stop = stopFrom('2027-01');
    // The one that was to begin in February is not on the page now but among the earlier ones.
    const { page, items } = await more({ inForce: rule(), coming: [stop], newest: stop });
    expect(ids(items)).toEqual(['doNotStop']);
    await page.act(() => {
      press(items[0] ?? {}, 'onSelect');
    });
    expect(actions.resume.mock.calls.map(([input]) => input as unknown)).toEqual([
      { entityId: 1, roleKey: 'accounts', metric: 'orders', expectedVersion: 5 },
    ]);
    const said = vi.mocked(toast.success).mock.calls[0]?.[0];
    expect(said).toContain('stopTakenBack');
    expect(said).toContain('backPays {"month":"January 2027","amount":"₹500.00"');
    expect(said).toContain(
      'backPaysUpTo {"month":"February 2027","amount":"₹450.00","most":"₹600.00"',
    );
    expect(said).toContain('backNothing {"month":"April 2027"}');
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('offers it before the rule has begun too, and neither once it is stopped', async () => {
    const stop = stopFrom('2026-08');
    expect(ids((await more({ coming: [stop], newest: stop })).items)).toEqual(['doNotStop']);
    const now = stopFrom('2026-06');
    expect(ids((await more({ inForce: now, newest: now })).items)).toEqual([]);
  });

  it('stops the rule the page has read, and reads another’s again before the next press (N4)', async () => {
    actions.archive.mockResolvedValue({ ok: false, error: 'incentive_rule_changed_meanwhile' });
    const { page, items } = await more({ inForce: rule() });
    await page.act(() => {
      press(items[0] ?? {}, 'onSelect');
    });
    const question = () => part(page.current(), (props) => 'onConfirm' in props);
    const confirm = () =>
      page.act(() => {
        press(question(), 'onConfirm');
      });
    await confirm();
    expect(question()).toMatchObject({ open: true, error: 'incentive_rule_changed_meanwhile' });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await page.render(given({ inForce: rule(), newest: rule({ id: 'r9', version: 9 }) }));
    await confirm();
    expect(actions.archive.mock.calls.map(([input]) => input as unknown)).toMatchObject([
      { effectiveFrom: '2026-06', expectedVersion: 4 },
      { effectiveFrom: '2026-06', expectedVersion: 9 },
    ]);
    await page.leave();
  });
});

describe('a rule published after another one was (findings 9 and 14)', () => {
  it('names the version it read, and works out anew what it does once refused', async () => {
    actions.publish.mockResolvedValue({ ok: false, error: 'incentive_rule_changed_meanwhile' });
    const given = {
      company: { id: 1, name: 'One' },
      from: rule(),
      roleNames: { accounts: 'Accounts' },
      effects: {},
      newest: { 'accounts orders': 4 },
      months: ['2026-06'],
    };
    const page = await mountHook(IncentiveRuleForm, given);
    const publish = () =>
      page.act(() => {
        press(
          part(page.current(), (props) => 'onSubmit' in props),
          'onSubmit',
        );
      });
    await publish();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    // The page's own answer, with what was typed kept.
    await page.render({ ...given, newest: { 'accounts orders': 5 } });
    await publish();
    expect(actions.publish.mock.calls.map(([input]) => input as unknown)).toMatchObject([
      { expectedVersion: 4, slabs: [{ fromPct: '80', perUnit: '500.00' }] },
      { expectedVersion: 5, slabs: [{ fromPct: '80', perUnit: '500.00' }] },
    ]);
    await page.leave();
  });

  it('is the first of its role and measure when there is none', async () => {
    actions.publish.mockResolvedValue(ok(rule()));
    const page = await mountHook(IncentiveRuleForm, {
      company: { id: 1, name: 'One' },
      from: rule(),
      roleNames: { accounts: 'Accounts' },
      effects: {},
      newest: { 'store_manager kw': 2 },
      months: ['2026-06'],
    });
    await page.act(() => {
      press(
        part(page.current(), (props) => 'onSubmit' in props),
        'onSubmit',
      );
    });
    expect(actions.publish.mock.calls[0]?.[0]).toMatchObject({ expectedVersion: null });
    expect(router.push).toHaveBeenCalledTimes(1);
    await page.leave();
  });
});
