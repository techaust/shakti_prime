// @vitest-environment jsdom
import type { PlaybookDirectiveDto, PlaybookPeopleDto, PlaybookReviewDto } from '@shakti/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  unmount,
} from '../../testing/mount';
import { router } from '../../testing/navigation';
import { there } from '../../testing/there';
import type { CommandFailure } from '../screens/use-command';
import { PlaybookScreen } from './playbook-screen';

const actions = vi.hoisted(() => ({
  approveDirective: vi.fn(),
  draftDirective: vi.fn(),
  editDirective: vi.fn(),
  listPlaybook: vi.fn(),
  playbookCheckWait: vi.fn(),
  recheckPlaybookReview: vi.fn(),
  resolveConflict: vi.fn(),
  retireDirective: vi.fn(),
}));
vi.mock('../../actions/playbook', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const ID = (n: number) => `01990000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const words = en.playbook;

const directive = (n: number, more: Partial<PlaybookDirectiveDto> = {}): PlaybookDirectiveDto => ({
  id: ID(n),
  entityId: null,
  type: 'policy',
  audience: 'staff',
  title: `Rule ${String(n)}`,
  text: `Words of rule ${String(n)}.`,
  sourceFileId: null,
  sourcePosition: null,
  state: 'draft',
  approvedBy: null,
  approvedAt: null,
  retiredReason: null,
  retiredAt: null,
  conflictsWith: [],
  checkedAt: '2026-12-20T06:30:00.000Z',
  createdBy: ID(90),
  createdAt: '2026-12-20T06:00:00.000Z',
  updatedAt: '2026-12-20T06:30:00.000Z',
  ...more,
});
type Pair = PlaybookReviewDto['pairs'][number];
const pair = (n: number, check: Partial<Pair['check']> = {}): Pair => ({
  check: {
    id: ID(n + 50),
    directiveId: ID(1),
    otherId: ID(n),
    distance: 0.2,
    label: 'conflict',
    reason: 'The times differ.',
    resolution: null,
    resolutionNote: null,
    resolvedBy: null,
    resolvedAt: null,
    ...check,
  },
  other: {
    id: ID(n),
    entityId: null,
    type: 'policy',
    audience: 'staff',
    title: `In force ${String(n)}`,
    text: 'Within 30 minutes.',
    state: 'approved',
  },
});
const reviewOf = (
  d: PlaybookDirectiveDto,
  more: Partial<PlaybookReviewDto> = {},
): PlaybookReviewDto => ({ directive: d, source: null, pairs: [], ...more });

const LOOK = { state: 'draft', type: null, company: null, rule: undefined } as const;
const list = [directive(1), directive(2)];
const screen = (
  review?: PlaybookReviewDto,
  {
    canApprove = true,
    rules = list,
    gone = false,
    people = { writtenByName: 'A Manager', approvedByName: null },
    ruleFailure,
    named = review?.directive.id,
  }: {
    canApprove?: boolean;
    rules?: PlaybookDirectiveDto[];
    gone?: boolean;
    people?: PlaybookPeopleDto | null;
    ruleFailure?: CommandFailure;
    /** The rule the address names; empty for none. */
    named?: string | undefined;
  } = {},
) => (
  <PlaybookScreen
    look={{ ...LOOK, rule: named === '' ? undefined : named }}
    page={{ directives: rules, nextCursor: null }}
    review={review}
    people={people ?? undefined}
    gone={gone}
    ruleFailure={ruleFailure}
    writer={{
      companies: [{ id: 1, name: 'Shakti Supreme' }],
      allCompanies: true,
      readsManagement: true,
    }}
    canApprove={canApprove}
    empty={<p>nothing here</p>}
  />
);
const has = (name: string) =>
  [...document.querySelectorAll('button')].some((b) => b.textContent === name);
const asked = (keep: string) => vi.waitFor(() => button(keep));
const say = (text: string) =>
  acted(() => {
    const box = document.querySelector('textarea');
    if (box === null) throw new Error('no box for the reason');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });

/** The button of that name drawn last: a question's own, over the one that opened it. */
const lastButton = (name: string) =>
  there([...document.querySelectorAll('button')].filter((b) => b.textContent === name).at(-1));

// The parts that load when they are used are there at once.
beforeAll(() =>
  Promise.all([import('./rule-pane'), import('./rule-question'), import('@shakti/ui/notice-band')]),
);
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  for (const action of Object.values(actions)) action.mockReset();
  for (const move of Object.values(router)) move.mockReset();
});
afterEach(async () => {
  vi.useRealTimers();
  await unmount();
});

describe('with no rule chosen', () => {
  const none = reviewOf(there(list[0]));

  it('the first stands beside the list, not as the page’s open one, and is approved from there', async () => {
    actions.approveDirective.mockResolvedValue({ ok: true, data: directive(1) });
    // The address names none: the server read the list's first.
    await mount(screen(none, { named: '' }));
    const first = there(document.querySelector('[data-first]'));
    expect(first.textContent).toContain('Rule 1');
    expect(first.getAttribute('aria-current')).toBeNull();
    expect(document.querySelector('[data-beside-open]')).toBeNull();
    expect(document.querySelector('[data-first-open]')?.textContent ?? '').toContain(
      'Words of rule 1.',
    );
    await click(button(words.approve.approveButton));
    await asked(words.approve.notYet);
    await click(lastButton(words.approve.approveButton));
    await settled();
    expect(actions.approveDirective.mock.calls[0]?.[0]).toMatchObject({ directiveId: ID(1) });
  });

  it('a key acts on it only where it is in sight, as on a phone it is not', async () => {
    const inSight = vi.spyOn(Element.prototype, 'getClientRects');
    inSight.mockReturnValue([] as unknown as DOMRectList);
    await mount(screen(none, { named: '' }));
    await press('a');
    await settled();
    expect(document.querySelector('[role="dialog"],[role="alertdialog"]')).toBeNull();
    await press('j');
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining(ID(1)), { scroll: false });
    inSight.mockReturnValue([{}] as unknown as DOMRectList);
    await press('j');
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining(ID(2)), { scroll: false });
    await press('a');
    await asked(words.approve.notYet);
    inSight.mockRestore();
  });
});

describe('approving a rule', () => {
  it('asks once, sends it once however often it is pressed, and leaves the list', async () => {
    const held = heldAction();
    actions.approveDirective.mockImplementation(held.action);
    await mount(screen(reviewOf(there(list[0]))));
    await settled();
    await click(button(words.approve.approveButton));
    await asked(words.approve.notYet);
    expect(held.action).not.toHaveBeenCalled();
    const confirm = lastButton(words.approve.approveButton);
    await click(confirm);
    await click(confirm);
    expect(held.action).toHaveBeenCalledTimes(1);
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      directiveId: ID(1),
      seen: { type: 'policy', audience: 'staff', title: 'Rule 1', text: 'Words of rule 1.' },
    });
    await held.answer(0, { ok: true, data: directive(1, { state: 'approved' }) });
    await settled();
    expect(router.replace).toHaveBeenCalledWith('/knowledge/playbook', { scroll: false });
  });

  it('stays asked and says why when it is refused', async () => {
    actions.approveDirective.mockResolvedValue({ ok: false, error: 'playbook_conflict_open' });
    await mount(screen(reviewOf(there(list[0]))));
    await press('a');
    await asked(words.approve.notYet);
    await click(lastButton(words.approve.approveButton));
    await settled();
    expect(document.querySelector('[role="dialog"],[role="alertdialog"]')).not.toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).not.toBe('');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('is not approved in words nobody read: shows a colleague’s, and approves those next', async () => {
    const newer = 'A free second pump with every order.';
    actions.approveDirective.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['text'],
        now: { type: 'policy', audience: 'staff', title: 'Rule 1', text: newer },
        by: { kind: 'person', name: 'A Colleague' },
        at: null,
      },
    });
    await mount(screen(reviewOf(there(list[0]))));
    await click(button(words.approve.approveButton));
    await asked(words.approve.notYet);
    await click(lastButton(words.approve.approveButton));
    await settled();
    const question = there(document.querySelector('[role="dialog"],[role="alertdialog"]'));
    expect(question.textContent).toContain(en.common.changed.heading);
    expect(question.textContent).toContain('Last changed by A Colleague.');
    expect(question.textContent).toContain('Words of rule 1.');
    expect(question.textContent).toContain(newer);
    expect(router.replace).not.toHaveBeenCalled();
    actions.approveDirective.mockResolvedValue({ ok: true, data: directive(1) });
    await click(lastButton(words.approve.approveButton));
    await settled();
    expect(actions.approveDirective.mock.calls[1]?.[0]).toMatchObject({
      seen: { title: 'Rule 1', text: newer },
    });
  });

  it('is not offered to a General Manager, who reads who decides', async () => {
    await mount(screen(reviewOf(there(list[0])), { canApprove: false }));
    expect(has(words.approve.approveButton)).toBe(false);
    expect(document.body.textContent).toContain(words.band.executiveApproves);
    await press('a');
    await settled();
    expect(document.querySelector('[role="dialog"],[role="alertdialog"]')).toBeNull();
  });

  it('is not offered while the rule is being checked', async () => {
    await mount(screen(reviewOf(directive(1, { checkedAt: null }))));
    expect(has(words.approve.approveButton)).toBe(false);
    expect(document.body.textContent).toContain(words.band.checking.title);
  });
});

describe('a clash', () => {
  const clash = reviewOf(directive(1, { conflictsWith: [ID(7)] }), { pairs: [pair(7), pair(8)] });

  it('stands at the top with its two ways out, the approved rules beside the rule', async () => {
    await mount(screen(clash));
    const text = document.body.textContent;
    expect(text).toContain(words.band.conflict);
    expect(text).toContain('“In force 7” is in force.');
    expect(text).toContain('One more rule to settle after this one.');
    expect(text).toContain('Within 30 minutes.');
    expect(has(words.approve.approveButton)).toBe(false);
    expect(has(words.retireOther.openButton)).toBe(true);
    expect(has(words.bothHold.openButton)).toBe(true);
  });

  it('is settled with a reason, for the pair the band names', async () => {
    actions.resolveConflict.mockResolvedValue({ ok: true, data: pair(7).check });
    await mount(screen(clash));
    await click(button(words.bothHold.openButton));
    await asked(words.bothHold.keepIt);
    const confirm = () => lastButton(words.bothHold.confirm);
    await click(confirm());
    expect(document.body.textContent).toContain(words.bothHold.whyMissing);
    expect(actions.resolveConflict).not.toHaveBeenCalled();
    await say('One is for the busy season.');
    await click(confirm());
    await settled();
    expect(actions.resolveConflict).toHaveBeenCalledWith(
      {
        entityId: 1,
        checkId: ID(57),
        resolution: 'not_a_conflict',
        note: 'One is for the busy season.',
        seen: {
          type: 'policy',
          audience: 'staff',
          title: 'Rule 1',
          text: 'Words of rule 1.',
          otherType: 'policy',
          otherAudience: 'staff',
          otherTitle: 'In force 7',
          otherText: 'Within 30 minutes.',
          otherState: 'approved',
        },
      },
      expect.anything(),
    );
    expect(router.refresh).toHaveBeenCalled();
  });

  it('names who settles it to one who cannot, and hides what they may not read', async () => {
    await mount(screen(clash, { canApprove: false }));
    expect(document.body.textContent).toContain(words.band.executiveSettles);
    expect(has(words.bothHold.openButton)).toBe(false);
    await unmount();
    await mount(screen({ ...clash, pairs: [{ ...pair(7), other: null }] }));
    expect(document.body.textContent).toContain(words.review.otherHidden);
    expect(has(words.bothHold.openButton)).toBe(false);
  });
});

describe('the list beside the rule', () => {
  it('opens each rule at its address, and says where a draft stands', async () => {
    const rules = [
      directive(1, { checkedAt: null }),
      directive(2, { conflictsWith: [ID(7)] }),
      directive(3),
    ];
    await mount(screen(undefined, { rules }));
    const rows = [...document.querySelectorAll<HTMLAnchorElement>('a[data-beside-row]')];
    expect(rows[1]?.getAttribute('href')).toBe(`/knowledge/playbook?view=draft&rule=${ID(2)}`);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining(words.list.checking),
      expect.stringContaining(words.list.clash),
      expect.stringContaining(words.list.ready),
    ]);
  });

  it('moves with J and K, and leaves the keys to a box', async () => {
    await mount(screen(reviewOf(there(list[0]))));
    await press('j');
    expect(router.push).toHaveBeenLastCalledWith(`/knowledge/playbook?view=draft&rule=${ID(2)}`, {
      scroll: false,
    });
    router.push.mockClear();
    await press('k');
    expect(router.push).not.toHaveBeenCalled();
    const box = document.body.appendChild(document.createElement('input'));
    box.focus();
    await press('j');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says why the rule the address names was not read, and never that it is gone', async () => {
    const failure = { error: 'internal' as const, sentence: en.errors.internal, attempt: 0 };
    await mount(screen(undefined, { ruleFailure: failure }));
    await settled();
    expect(document.body.textContent).toContain(en.errors.internal);
    expect(document.body.textContent).not.toContain(words.review.gone);
  });

  it('gives the day alone when the names could not be read', async () => {
    await mount(screen(reviewOf(directive(1)), { people: null }));
    await settled();
    expect(document.body.textContent).toContain(words.review.writtenBy);
    expect(document.body.textContent).not.toContain(words.review.someone);
  });

  it('says that a rule the address names cannot be opened', async () => {
    await mount(screen(undefined, { gone: true }));
    await settled();
    expect(document.body.textContent).toContain(words.review.gone);
    expect(document.querySelectorAll('a[data-beside-row]')).toHaveLength(2);
  });
});

it('reads a rule again until it is checked, and its row follows', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  actions.recheckPlaybookReview.mockResolvedValue({ ok: true, data: reviewOf(directive(1)) });
  const unchecked = directive(1, { checkedAt: null });
  await mount(screen(reviewOf(unchecked), { rules: [unchecked] }));
  vi.advanceTimersByTime(3_000);
  await settled();
  expect(document.querySelector('a[data-beside-row]')?.textContent).toContain(words.list.ready);
  expect(has(words.approve.approveButton)).toBe(true);
  vi.advanceTimersByTime(30_000);
  expect(actions.recheckPlaybookReview).toHaveBeenCalledTimes(1);
});

it('shows a rule’s words as text, with who wrote it and the part of the file it comes from', async () => {
  await mount(
    screen(
      reviewOf(directive(1, { text: '<b>Never</b> promise', sourceFileId: ID(5) }), {
        source: { knowledgeFileId: ID(5), title: 'Papers', position: 2, text: 'A passage.' },
      }),
    ),
  );
  expect(document.querySelector('b')).toBeNull();
  expect(document.body.textContent).toContain('<b>Never</b> promise');
  expect(document.body.textContent).toContain('A Manager, 20-12-2026');
  const from = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Papers, part 3');
  expect(from?.getAttribute('href')).toBe(`/knowledge/files/${ID(5)}?part=3#part-3`);
});

it('retires a rule in force with a reason', async () => {
  actions.retireDirective.mockResolvedValue({ ok: true, data: directive(1, { state: 'retired' }) });
  await mount(
    screen(reviewOf(directive(1, { state: 'approved', approvedAt: '2026-12-21T06:00:00.000Z' }))),
  );
  await click(button(words.retire.openButton));
  await asked(words.retire.keepIt);
  await say('Replaced.');
  await click(lastButton(words.retire.openButton));
  await settled();
  expect(actions.retireDirective).toHaveBeenCalledWith(
    {
      entityId: 1,
      directiveId: ID(1),
      reason: 'Replaced.',
      seen: {
        type: 'policy',
        audience: 'staff',
        title: 'Rule 1',
        text: 'Words of rule 1.',
        state: 'approved',
      },
    },
    expect.anything(),
  );
  expect(router.replace).toHaveBeenCalled();
});

it('an edit over a colleague’s keeps what was typed and shows theirs, in the boxes nobody typed in too', async () => {
  actions.editDirective.mockResolvedValue({
    ok: false,
    error: 'changed_since_read',
    asRead: {
      changed: ['title', 'text'],
      now: { type: 'policy', audience: 'staff', title: 'Their name', text: 'Their words.' },
      by: { kind: 'person', name: 'A Colleague' },
      at: null,
    },
  });
  await mount(screen(reviewOf(there(list[0]))));
  await click(button(words.edit.openButton));
  const text = await vi.waitFor(() => there(document.querySelector('textarea')));
  await say('My words.');
  const save = () => button(words.form.save);
  await click(save());
  await settled();
  expect(document.body.textContent).toContain(en.common.changed.heading);
  expect(document.body.textContent).toContain('Their words.');
  expect(text.value).toBe('My words.');
  expect(document.querySelector<HTMLInputElement>('#directive-title')?.value).toBe('Their name');
  actions.editDirective.mockResolvedValue({ ok: true, data: directive(1) });
  await click(save());
  await settled();
  expect(actions.editDirective.mock.calls.map(([sent]) => sent as unknown)).toMatchObject([
    { title: 'Rule 1', text: 'My words.', seen: { title: 'Rule 1', text: 'Words of rule 1.' } },
    { title: 'Their name', text: 'My words.', seen: { title: 'Their name', text: 'Their words.' } },
  ]);
});
