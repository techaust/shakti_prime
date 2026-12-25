import type { LeftSignInDto, NightClosedDto, PersonStandingDto } from '@shakti/contracts';
import type { QuestionProps } from '@shakti/ui/question';
import type { Route } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ClosedLastNight } from './closed-last-night';
import { LeftQuestion, type LeavingFacts } from './left-question';
import { LeftSignIns } from './left-sign-ins';
import { ReinstateQuestion } from './reinstate-question';
import { StandingSection } from './standing';

vi.mock('../../actions/hr', () => ({
  readLastDayVisits: vi.fn(),
  cancelLeaving: vi.fn(),
  deactivateEmployee: vi.fn(),
  reinstateEmployee: vi.fn(),
}));
vi.mock('../../actions/admin', () => ({ reactivateUser: vi.fn(), suspendUser: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
// The dialog is fetched when it is asked; what it is given to say is what these read.
vi.mock('@shakti/ui/question', () => ({
  Question: ({ title, detail, field, reason, confirmLabel }: QuestionProps) => (
    <div>
      <h2>{title}</h2>
      <p>{detail}</p>
      <p>{field?.helper}</p>
      <p>{field?.problem}</p>
      <p>{reason?.required === true ? 'reason needed' : ''}</p>
      <button>{confirmLabel}</button>
    </div>
  ),
}));

const render = (node: ReactNode): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );

const USER = '01990000-0000-7000-8000-00000000e001';
const RECORD = '01990000-0000-7000-8000-00000000e002';
const COMPANIES = { 1: 'First', 2: 'Second' };

const person = (over: Partial<LeftSignInDto> = {}): LeftSignInDto => ({
  userId: USER,
  name: 'Mohan Lal',
  companies: [{ entityId: 1, roleKey: 'store_manager', employeeId: RECORD, leftOn: '2026-11-30' }],
  onStaffElsewhere: false,
  takenOff: false,
  canChangeAccess: true,
  ...over,
});
/** The words alone: a date is held together in a mark of its own. */
const words = (html: string) => html.replace(/<[^>]+>/g, '');
const list = (...people: LeftSignInDto[]) =>
  render(<LeftSignIns left={{ people, more: false }} companies={COMPANIES} />);
const button = (label: string) => new RegExp(`<button[^>]*aria-label="${label}"`);

describe('who left and can still sign in', () => {
  it('names them with the day, the way to them, and Suspend beside it', () => {
    const html = list(person());
    expect(words(html)).toContain('Mohan Lal left on 30-11-2026');
    // Neither the date nor the area to press breaks on a phone.
    expect(html).toContain('<span class="whitespace-nowrap">30-11-2026</span>');
    expect(html).toMatch(/<a class="[^"]*max-md:min-h-control-phone/);
    expect(html).toContain(`href="/admin/users/${USER}"`);
    expect(html).toMatch(button('Suspend Mohan Lal'));
  });

  it('offers their roles, not Suspend, where another company has them at work', () => {
    const html = list(person({ onStaffElsewhere: true }));
    expect(html).not.toMatch(button('Suspend Mohan Lal'));
    expect(html).toContain('Change roles');
    expect(html).toContain(`href="/admin/users/${USER}?change=roles"`);
    expect(html).toContain('Take away their role in First.');
  });

  it('says to view every company first, with no button that would be refused', () => {
    const html = list(person({ canChangeAccess: false }));
    expect(html).not.toContain('<button');
    expect(html).toContain('Choose All companies at the top of the screen first.');
  });

  it('never says of a sign-in taken off a record that its person left', () => {
    const html = list(person({ takenOff: true }));
    expect(html).toContain('Mohan Lal may have left');
    expect(words(html)).not.toContain('Mohan Lal left on');
    expect(html).toMatch(button('Suspend Mohan Lal'));
  });

  it('is nothing when nobody is left to close', () => {
    expect(list()).toBe('');
  });
});

describe('whose sign-in the night closed', () => {
  const row = (over: Partial<NightClosedDto> = {}): NightClosedDto => ({
    entityId: 1,
    userId: USER,
    name: 'Mohan Lal',
    employeeId: RECORD,
    backOnStaff: false,
    stillClosed: true,
    ...over,
  });
  const show = (closed: NightClosedDto[], canPutBack: boolean, canOpen: boolean) =>
    render(
      <ClosedLastNight
        closed={closed}
        companies={COMPANIES}
        canPutBack={canPutBack}
        canOpen={canOpen}
      />,
    );
  const putBack = new RegExp(
    `<a[^>]*aria-label="Put back Mohan Lal on the staff list"[^>]*href="/hr/people/${RECORD}"`,
  );
  const open = button('Reactivate Mohan Lal');

  it('leads HR to their page to put them back, and never opens their sign-in', () => {
    expect(show([row()], true, false)).toMatch(putBack);
    const back = show([row({ backOnStaff: true })], true, false);
    expect(back).not.toMatch(open);
    expect(back).toContain('Ask an Executive to reactivate their sign-in.');
  });

  it('lets an Executive open the sign-in once they are back, and not before', () => {
    expect(show([row()], true, true)).not.toMatch(open);
    expect(show([row({ backOnStaff: true })], true, true)).toMatch(open);
  });

  it('says so where an Executive opened the sign-in and the staff list still says they left', () => {
    const html = show([row({ stillClosed: false })], true, false);
    expect(html).toContain('Marked as left in First. Their sign-in is open again.');
    expect(html).toMatch(putBack);
  });

  it('offers nothing on a record the reader may not change, and is nothing on most mornings', () => {
    expect(show([row({ employeeId: null })], true, true)).not.toMatch(/<button|<a /);
    expect(show([], true, true)).toBe('');
  });
});

const nothing: PersonStandingDto = {
  openLeads: [],
  projects: [],
  visits: [],
  chats: [],
  leaveToDecide: [],
  correctionsToDecide: [],
  claimsToDecide: [],
  teams: [],
};

describe("HR's question before Mark as left", () => {
  const ask = (facts: Partial<LeavingFacts>, leftOn: string | null = null) =>
    render(
      <LeftQuestion
        employeeId={RECORD}
        name="Mohan Lal"
        leftOn={leftOn}
        facts={{
          leaving: { signIn: 'open', someoneTold: true },
          closesItself: false,
          standing: nothing,
          plans: false,
          ...facts,
        }}
        companies={COMPANIES}
        returnFocusTo={() => []}
        onLinkSignIn={vi.fn()}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
    );

  it('says that they can still sign in, until when and who closes it', () => {
    const html = ask({});
    expect(html).toContain('This does not close their sign-in.');
    expect(html).toContain('until an Executive suspends them');
    expect(html).not.toContain('no one would be told');
    expect(ask({ closesItself: true })).toContain('until the night after their last day');
  });

  it('says so when no other Executive would hear of it', () => {
    expect(ask({ leaving: { signIn: 'open', someoneTold: false } })).toContain(
      'Make another person an Executive before they go.',
    );
  });

  it('offers to link a sign-in where none is linked, and says nothing is left to close when closed', () => {
    const none = ask({ leaving: { signIn: 'none', someoneTold: true }, standing: undefined });
    expect(none).toContain('No sign-in is linked to this record.');
    expect(none).toContain('Link their sign-in');
    const closed = ask({ leaving: { signIn: 'closed', someoneTold: true } });
    expect(closed).toContain('Their sign-in is closed already.');
    expect(closed).not.toContain('Link their sign-in');
  });

  it('never says they can no longer sign in when that could not be read', () => {
    expect(ask({ leaving: undefined })).toContain('Their sign-in could not be checked.');
  });

  it('lists what stands in their name, and says that an Executive sees the rest', () => {
    const html = ask({
      standing: { ...nothing, leaveToDecide: [{ entityId: 1, count: 2 }], openLeads: null },
    });
    expect(html).toContain('2 leave decisions to make: First');
    expect(html).toContain('An Executive also sees what is not shown here');
  });

  it('asks for the last day', () => {
    expect(ask({})).toContain('Type their last day.');
  });

  it('says that they work as before until then, and what cannot be undone afterwards', () => {
    const html = ask({});
    expect(html).toContain('Until their last day is over they work as before.');
    expect(html).toContain('you can change the day or take it back');
    expect(html).toContain('not undo the days between');
    expect(html).toContain('Mark Mohan Lal as left?');
    expect(ask({}, '2027-01-31')).toContain('Change the last day of Mohan Lal?');
  });
});

describe('putting a person back on the staff list', () => {
  it('says what goes on, what does not come back and whose the sign-in is to open, and asks why', () => {
    const html = render(
      <ReinstateQuestion
        employeeId={RECORD}
        name="Mohan Lal"
        leftOn="2026-12-05"
        leaveNotBack={[
          { from: '2026-12-10', to: '2026-12-12' },
          { from: '2026-12-20', to: '2026-12-20' },
        ]}
        returnFocusTo={() => []}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    expect(html).toContain('10-12-2026 to 12-12-2026 and 20-12-2026');
    expect(html).toContain('after their last day on 05-12-2026');
    expect(html).toContain('an Executive reactivates it in People');
    expect(html).toContain('check them in attendance and in the salary sheet');
    expect(html).toContain('reason needed');
  });
});

describe('what stands in the name of a person who left', () => {
  it('leads to where each is handed over, and is nothing when nothing stands', () => {
    const show = (standing: PersonStandingDto) =>
      render(
        <StandingSection
          name="Mohan Lal"
          standing={standing}
          companies={COMPANIES}
          links={{ openLeads: `/admin/users/${USER}` as Route }}
        />,
      );
    const html = show({
      ...nothing,
      openLeads: [{ entityId: 1, count: 1 }],
      visits: [{ entityId: 2, count: 2 }],
    });
    expect(html).toContain('1 open lead');
    expect(html).toContain('Move their leads');
    expect(html).toMatch(/<a class="[^"]*inline-flex[^"]*"[^>]*>Move their leads/);
    expect(html).toContain('2 visits to come');
    expect(html).not.toContain('Open the schedule');
    expect(show(nothing)).toBe('');
  });
});
