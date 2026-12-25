// @vitest-environment jsdom
import type { ExpenseClaimDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { askBeforeLeaving } from '../screens/unsaved';
import { ClaimEditor } from './claim-editor';
import type { Editing, EditLine } from './claim-lines';

// A claim that cannot be saved names the spend it is about (docs/runs/phase7/fu-told-before.md
// point 3): the sentence stands at that spend, the focus goes there, and that spend alone no
// longer says its receipt is saved. The spend is known by itself, not by its place in the form.

// The browser's own, which the page's header measures itself with and jsdom has not.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const actions = vi.hoisted(() => ({
  createExpenseClaim: vi.fn(),
  updateExpenseClaim: vi.fn(),
  submitExpenseClaim: vi.fn(),
}));
vi.mock('../../actions/expenses', () => actions);
vi.mock('../../actions/files', () => ({}));
const sendFile = vi.hoisted(() => vi.fn());
vi.mock('../files/send-file', () => ({ sendFile }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/my-work/claims/new',
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const spend = (n: number) => id(0x10 + n);
const receipt = (n: number) => id(0xf0 + n);
const JOB = id(0xa1);

/** The copy of a claim turned down: three spends, each with the receipt it had. */
const copy: Editing = {
  id: id(1),
  entityId: 1,
  known: false,
  lines: [1, 2, 3].map((n) => ({
    id: spend(n),
    category: 'fuel',
    spentOn: '2026-12-20',
    amount: '100.00',
    description: `Diesel ${String(n)}`,
    receiptFileId: receipt(n),
    projectId: JOB,
  })),
};
const screen = {
  projects: [{ id: JOB, entityId: 1, projectNo: 'PRJ/0001' }],
  claimedProjects: [],
};

const saved = {
  id: copy.id,
  entityId: 1,
  updatedAt: '2026-12-22T05:50:00.000Z',
} as ExpenseClaimDto;

let create: ReturnType<typeof heldAction>;

beforeEach(async () => {
  create = heldAction();
  actions.createExpenseClaim.mockImplementation(create.action);
  await mount(
    <ClaimEditor
      editing={copy}
      goesTo={[]}
      screen={screen}
      companies={[{ id: 1, name: 'Shakti Supreme' }]}
      receiptLimit={{ contentTypes: ['image/png'], maxBytes: 1024 }}
    />,
  );
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

/** The spend `n` as the form shows it, wherever it stands. */
const at = (n: number): HTMLElement =>
  document.getElementById(`${spend(n)}-amount`)?.closest('fieldset') ??
  document.createElement('fieldset');
const says = (n: number, words: string) => at(n).textContent.includes(words);
const times = (words: string) => document.body.textContent.split(words).length - 1;
const chooseButton = (n: number) =>
  document.querySelector<HTMLElement>(`button[aria-controls="${spend(n)}-receipt"]`);
const save = () => click(button(en.expenses.saveDraft));
const refuse = (call: number, error: string, field?: string) =>
  create.answer(call, { ok: false, error, ...(field === undefined ? {} : { field }) });

/** The sentences read out under the form, beside no spend. */
const underTheForm = () =>
  [...document.querySelectorAll('[role="alert"]')]
    .filter((alert) => alert.closest('fieldset') === null)
    .map((alert) => alert.textContent);
async function choosePhoto(n: number): Promise<void> {
  // A spend with a receipt shows that it has one; its uploader opens with Replace.
  if (chooseButton(n) === null) await click(button(en.expenses.replaceReceipt, at(n)));
  const input = document.getElementById(`${spend(n)}-receipt`) as HTMLInputElement;
  Object.defineProperty(input, 'files', {
    value: [new File(['x'], 'bill.png', { type: 'image/png' })],
  });
  await acted(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const MISSING = en.errors.expense_receipt_missing;
const ON_FILE = en.expenses.receiptOnFile;

/** Types into a box, as a person does. */
const type = async (id: string, value: string) => {
  const box = document.getElementById(id) as HTMLInputElement;
  await acted(() => {
    // Past React's own setter, so that it sees the box change as it does for a person typing.
    Reflect.set(HTMLInputElement.prototype, 'value', value, box);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('a claim that cannot be saved', () => {
  it('asks for another photo only once Replace is pressed, and goes to choosing it', async () => {
    expect([1, 2, 3].map(chooseButton)).toEqual([null, null, null]);
    await click(button(en.expenses.replaceReceipt, at(2)));
    expect([1, 2, 3].map((n) => says(n, ON_FILE))).toEqual([true, false, true]);
    expect(document.activeElement).toBe(chooseButton(2));
    // Nothing is lost by opening it: the claim still holds the receipt it had.
    await save();
    const sent = create.action.mock.calls[0]?.[0] as { lines: { receiptFileId: string }[] };
    expect(sent.lines.map((l) => l.receiptFileId)).toEqual([receipt(1), receipt(2), receipt(3)]);
    await create.answer(0, { ok: false, error: 'network' });
  });

  it('says so at the spend whose receipt it is about, and puts the person there', async () => {
    expect([1, 2, 3].map((n) => says(n, ON_FILE))).toEqual([true, true, true]);
    await save();
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    expect([1, 2, 3].map((n) => says(n, MISSING))).toEqual([false, true, false]);
    expect(times(MISSING)).toBe(1);
    expect([1, 2, 3].map((n) => says(n, ON_FILE))).toEqual([true, false, true]);
    // The control a keyboard reaches, which a screen reader reads with the sentence.
    expect(document.activeElement).toBe(chooseButton(2));
    const described = chooseButton(2)?.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(described.map((d) => document.getElementById(d)?.textContent).join(' ')).toContain(
      MISSING,
    );
    expect(at(2).querySelector('[role="alert"]')?.textContent).toBe(MISSING);
  });

  it('names it again, with the focus, after another try with the same receipt', async () => {
    await save();
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    await save();
    await refuse(1, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    expect(says(2, MISSING)).toBe(true);
    expect(document.activeElement).toBe(chooseButton(2));
  });

  it('keeps to the spend once one before it was taken off, and names the right one then', async () => {
    await save();
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    await click(button(en.expenses.removeSpend, at(1)));
    expect([2, 3].map((n) => says(n, MISSING))).toEqual([true, false]);
    expect([2, 3].map((n) => says(n, ON_FILE))).toEqual([false, true]);
    await save();
    await refuse(1, 'expense_receipt_used', 'lines.1.receiptFileId');
    await settled();
    expect(says(3, en.errors.expense_receipt_used)).toBe(true);
    expect(document.activeElement).toBe(chooseButton(3));
    // The one refused before still has no receipt the claim can be saved with.
    expect([2, 3].map((n) => says(n, ON_FILE))).toEqual([false, false]);
  });

  it('leaves the address alone when the answer comes after the person chose to leave', async () => {
    window.history.replaceState(null, '', '/my-work/claims');
    await type(`${spend(1)}-amount`, '640');
    await save();
    const go = vi.fn();
    askBeforeLeaving(go);
    await settled();
    await click(button(en.unsaved.leave));
    expect(go).toHaveBeenCalledTimes(1);
    await create.answer(0, { ok: true, data: saved });
    await settled();
    expect(window.location.pathname).toBe('/my-work/claims');
    // The list it goes to is read again, with the claim on it.
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('says nothing more once the refused spend is taken off', async () => {
    await save();
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    await click(button(en.expenses.removeSpend, at(2)));
    expect(times(MISSING)).toBe(0);
    expect([1, 3].map((n) => says(n, ON_FILE))).toEqual([true, true]);
  });

  it('drops the sentence as another receipt goes up for the spend', async () => {
    await save();
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    sendFile.mockImplementation(
      (
        _file: File,
        _for: unknown,
        _controls: unknown,
        _text: unknown,
        record: (id: string) => void,
      ) => {
        record(receipt(9));
        return Promise.resolve({ status: 'done', message: en.expenses.receiptReady });
      },
    );
    await choosePhoto(2);
    await settled();
    expect(says(2, MISSING)).toBe(false);
    expect(says(2, en.expenses.receiptReady)).toBe(true);
    await save();
    const sent = create.action.mock.calls[1]?.[0] as { lines: { receiptFileId: string }[] };
    expect(sent.lines.map((l) => l.receiptFileId)).toEqual([receipt(1), receipt(9), receipt(3)]);
    // Answered, since React holds every later test's save as pending while one is on its way.
    await create.answer(1, { ok: true, data: saved });
  });

  it('says so under the form when the refused spend was taken off before the answer', async () => {
    await save();
    await click(button(en.expenses.removeSpend, at(2)));
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    expect(underTheForm()).toEqual([MISSING]);
    expect([1, 3].map((n) => says(n, ON_FILE))).toEqual([true, true]);
  });

  it('says so under the form when the refused job was changed before the answer', async () => {
    await save();
    const job = document.getElementById(`${spend(3)}-for`) as HTMLSelectElement;
    await acted(() => {
      job.value = '';
      job.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await refuse(0, 'expense_project_missing', 'lines.2.projectId');
    await settled();
    expect(underTheForm()).toEqual([en.errors.expense_project_missing]);
  });

  it('leaves a photo going up alone when the answer is about the one before it', async () => {
    await save();
    let upload: AbortSignal | undefined;
    sendFile.mockImplementation((_file: File, _for: unknown, controls: { signal: AbortSignal }) => {
      upload = controls.signal;
      return new Promise(() => undefined);
    });
    await choosePhoto(2);
    await refuse(0, 'expense_receipt_missing', 'lines.1.receiptFileId');
    await settled();
    expect(underTheForm()).toEqual([MISSING]);
    expect(upload?.aborted).toBe(false);
    expect(button(en.files.uploader.cancel, at(2))).toBeInstanceOf(HTMLButtonElement);
  });

  it('says so at the job no longer the person’s, whose receipt is still saved', async () => {
    await save();
    await refuse(0, 'expense_project_missing', 'lines.2.projectId');
    await settled();
    const sentence = en.errors.expense_project_missing;
    expect([1, 2, 3].map((n) => says(n, sentence))).toEqual([false, false, true]);
    expect(document.activeElement?.id).toBe(`${spend(3)}-for`);
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
    expect([1, 2, 3].map((n) => says(n, ON_FILE))).toEqual([true, true, true]);
    const job = document.getElementById(`${spend(3)}-for`) as HTMLSelectElement;
    await acted(() => {
      job.value = '';
      job.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(times(sentence)).toBe(0);
  });

  it('says anything about no one spend once, under them all', async () => {
    const seen: string[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      seen.push(this.textContent);
    });
    await save();
    await refuse(0, 'expense_receipt_used');
    await settled();
    expect(times(en.errors.expense_receipt_used)).toBe(1);
    // Save stands at the foot of a phone's screen, so the sentence is brought into sight.
    expect(seen).toEqual([en.errors.expense_receipt_used]);
    expect([1, 2, 3].some((n) => says(n, en.errors.expense_receipt_used))).toBe(false);
    expect([1, 2, 3].map((n) => says(n, ON_FILE))).toEqual([true, true, true]);
  });

  it('takes the address of the claim once saved, and changes it from then on', async () => {
    await save();
    await create.answer(0, { ok: true, data: saved });
    await settled();
    expect(window.location.pathname).toBe(`/my-work/claims/${copy.id}`);
    expect(router.push).not.toHaveBeenCalled();
    await save();
    await settled();
    expect(actions.updateExpenseClaim).toHaveBeenCalledOnce();
    expect(create.action).toHaveBeenCalledOnce();
  });

  it('sends what it saved, and goes back to the list', async () => {
    actions.submitExpenseClaim.mockResolvedValue({ ok: true, data: saved });
    await click(button(en.expenses.send));
    await create.answer(0, { ok: true, data: saved });
    await settled();
    // Sent for approval as the person saw it, and no other claim for them.
    expect(actions.submitExpenseClaim.mock.calls[0]?.[0]).toEqual({
      id: copy.id,
      entityId: 1,
      seen: { lines: copy.lines },
    });
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/my-work/claims');
  });
});

describe('a claim of somebody on the staff of two companies', () => {
  const upload = (n: number, answer: Promise<unknown>) => {
    sendFile.mockImplementation(
      (_file: File, _for: unknown, _c: unknown, _t: unknown, record: (id: string) => void) => {
        record(receipt(n));
        return answer;
      },
    );
  };
  const done = { status: 'done', message: en.expenses.receiptReady };
  const goTo = async (company: string) => {
    const chip = [...document.querySelectorAll('label')].find((l) => l.textContent === company);
    await click(chip ?? document.createElement('label'));
  };
  const sentReceipts = (call: number) =>
    (create.action.mock.calls[call]?.[0] as { lines: { receiptFileId: string }[] }).lines.map(
      (l) => l.receiptFileId,
    );
  beforeEach(async () => {
    await unmount();
    await mount(
      <ClaimEditor
        editing={copy}
        goesTo={[]}
        screen={screen}
        companies={[
          { id: 1, name: 'Shakti Supreme' },
          { id: 3, name: 'Agro Solar Hub' },
        ]}
        receiptLimit={{ contentTypes: ['image/png'], maxBytes: 1024 }}
      />,
    );
  });

  it('no longer says that a receipt was added once the claim goes to another company', async () => {
    upload(9, Promise.resolve(done));
    await choosePhoto(2);
    await settled();
    expect(says(2, en.expenses.receiptReady)).toBe(true);
    await goTo('Agro Solar Hub');
    expect(times(en.expenses.receiptReady)).toBe(0);
    expect(times(ON_FILE)).toBe(0);
    await save();
    expect(create.action.mock.calls[0]?.[0]).toMatchObject({ entityId: 3 });
    expect(sentReceipts(0)).toEqual([null, null, null]);
    await create.answer(0, { ok: false, error: 'network' });
  });

  it('lets go of one still going up, which belongs to the company before', async () => {
    let arrive: (answer: unknown) => void = () => undefined;
    upload(9, new Promise((resolve) => (arrive = resolve)));
    await choosePhoto(2);
    await goTo('Agro Solar Hub');
    await acted(() => {
      arrive(done);
    });
    await settled();
    await save();
    expect(sentReceipts(0)).toEqual([null, null, null]);
    await create.answer(0, { ok: false, error: 'network' });
  });
});

describe('a claim changed on the phone while the page was open', () => {
  const W = en.expenses.changed;
  const C = en.common.changed;
  const known: Editing = { ...copy, known: true };
  const [diesel, second, third] = copy.lines as [EditLine, EditLine, EditLine];
  const hotel: EditLine = {
    ...diesel,
    id: spend(8),
    category: 'food',
    spentOn: '2026-12-21',
    amount: '1800.00',
    description: 'Hotel dinner',
    receiptFileId: receipt(8),
    projectId: null,
  };
  const now = [diesel, second, { ...third, receiptFileId: receipt(7) }, hotel];
  const refused = (lines: EditLine[], at = '2026-12-22T11:20:00.000Z') => ({
    ok: false,
    error: 'changed_since_read',
    asRead: { changed: ['lines'], by: { kind: 'self' }, at, now: { lines } },
  });
  let update: ReturnType<typeof heldAction>;
  let submit: ReturnType<typeof heldAction>;
  const sent = (action: ReturnType<typeof heldAction>, call: number) =>
    action.action.mock.calls[call]?.[0] as { lines?: EditLine[]; seen: { lines: EditLine[] } };
  const open = async (editing: Editing) => {
    await unmount();
    await mount(
      <ClaimEditor
        editing={editing}
        savedAt="2026-12-22T03:30:00.000Z"
        screen={screen}
        companies={[{ id: 1, name: 'Shakti Supreme' }]}
        receiptLimit={{ contentTypes: ['image/png'], maxBytes: 1024 }}
        goesTo={[]}
      />,
    );
  };
  const notice = () =>
    [...document.querySelectorAll<HTMLElement>('[role="group"]')].find((g) =>
      g.textContent.includes(C.heading),
    );
  const typed = async () => type(`${spend(1)}-amount`, '640.50');
  const mine = [{ ...diesel, amount: '640.50' }, second, third];

  beforeEach(async () => {
    update = heldAction();
    submit = heldAction();
    actions.updateExpenseClaim.mockImplementation(update.action);
    actions.submitExpenseClaim.mockImplementation(submit.action);
    await open(known);
  });

  it('says which spends the change began from: as it opened, then as last saved', async () => {
    await typed();
    await save();
    expect(sent(update, 0)).toEqual({
      id: copy.id,
      entityId: 1,
      lines: mine,
      seen: { lines: copy.lines },
    });
    await update.answer(0, { ok: true, data: saved });
    await settled();
    await type(`${spend(2)}-amount`, '90');
    await save();
    expect(sent(update, 1).seen.lines).toEqual(mine);
    await update.answer(1, { ok: true, data: saved });
  });

  it('shows what stands beside what was read, keeps what was typed, and goes on a second press', async () => {
    const seen: string[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      seen.push(this.textContent);
    });
    await typed();
    await save();
    await update.answer(0, refused(now));
    await settled();
    const told = notice();
    expect(document.activeElement).toBe(told);
    // It can be longer than a phone's screen, so it is shown from its first line.
    expect(seen).toEqual([C.heading]);
    expect(told?.textContent).toContain('Last changed 22-12-2026 16:50 by you.');
    const [was, stands] = [...(told?.querySelectorAll('dd') ?? [])].map((d) => d.textContent);
    // Each spend that differs, whole; another photo is said, since it looks the same.
    expect(was).toBe(
      'Fuel, ₹100.00 on 20-12-2026: Diesel 3. Job PRJ/0001, with a receipt.' +
        '2 spends are the same₹300.00 in all',
    );
    expect(stands).toBe(
      'Fuel, ₹100.00 on 20-12-2026: Diesel 3. Job PRJ/0001, with another receipt.' +
        'Food, ₹1,800.00 on 21-12-2026: Hotel dinner. Office spending, not for a job, with a receipt.' +
        '2 spends are the same₹2,100.00 in all',
    );
    // Said once: not a second time under the form.
    expect(underTheForm()).toEqual([]);
    expect((document.getElementById(`${spend(1)}-amount`) as HTMLInputElement).value).toBe(
      '640.50',
    );
    await save();
    expect(sent(update, 1)).toMatchObject({ lines: mine, seen: { lines: now } });
    await update.answer(1, { ok: true, data: saved });
    await settled();
    expect(notice()).toBeUndefined();
  });

  it('takes the claim there is into the form, so that no spend of the road is typed again', async () => {
    await typed();
    await type(`${spend(2)}-spent-on`, '01-12-2026');
    await save();
    await update.answer(0, refused(now));
    await settled();
    await click(button(W.apply));
    await settled();
    expect(notice()).toBeUndefined();
    const box = (n: number, name: string) =>
      (document.getElementById(`${spend(n)}-${name}`) as HTMLInputElement).value;
    expect([box(1, 'amount'), box(2, 'spent-on'), box(8, 'amount')]).toEqual([
      '100.00',
      '20-12-2026',
      '1800.00',
    ]);
    expect([1, 2, 3, 8].map((n) => says(n, ON_FILE))).toEqual([true, true, true, true]);
    expect(document.activeElement?.textContent).toBe(en.expenses.addSpend);
    await click(button(en.expenses.send));
    expect(sent(update, 1)).toMatchObject({ lines: now, seen: { lines: now } });
    await update.answer(1, { ok: true, data: saved });
    // Answered, since React holds every later test's press as pending while one is on its way.
    await submit.answer(0, { ok: true, data: saved });
  });

  it('is not sent for approval over it either, and tells a second change as it told the first', async () => {
    await click(button(en.expenses.send));
    await update.answer(0, { ok: true, data: saved });
    await settled();
    expect(sent(submit, 0).seen.lines).toEqual(copy.lines);
    await submit.answer(0, refused(now));
    await settled();
    expect(notice()?.textContent).toContain('Hotel dinner');
    expect(router.push).not.toHaveBeenCalled();
    // Pressed again: the claim is changed from what was shown, and changes once more meanwhile.
    await click(button(en.expenses.send));
    expect(sent(update, 1).seen.lines).toEqual(now);
    const later = [...now, { ...hotel, id: spend(9), description: 'Toll' }];
    await update.answer(1, refused(later, '2026-12-22T11:40:00.000Z'));
    await settled();
    expect(notice()?.textContent).toContain('Toll');
    await click(button(en.expenses.send));
    expect(sent(update, 2).seen.lines).toEqual(later);
    await update.answer(2, { ok: true, data: saved });
    await settled();
    await submit.answer(1, { ok: true, data: saved });
    await settled();
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/my-work/claims');
  });

  it('changes a new claim whose first answer was lost, from the spends it was made with', async () => {
    await open(copy);
    await save();
    await create.answer(0, { ok: false, error: 'network' });
    await settled();
    await typed();
    await save();
    // Another claim than the first, so another key: neither is answered for the other.
    const keys = create.action.mock.calls.map((call) => call[1]);
    expect(new Set(keys).size).toBe(2);
    await create.answer(1, { ok: false, error: 'expense_claim_lines_differ' });
    expect(sent(update, 0)).toMatchObject({ lines: mine, seen: { lines: copy.lines } });
    await update.answer(0, { ok: true, data: saved });
    await settled();
    expect(underTheForm()).toEqual([]);
    expect(document.body.textContent).toContain(en.expenses.draftTitle);
  });
});

describe('a claim that still lacks something', () => {
  const P = en.expenses.problems;

  it('says everything at once, each at its own spend, and goes to the first', async () => {
    await type(`${spend(1)}-amount`, '');
    await type(`${spend(2)}-amount`, 'about 90');
    await type(`${spend(2)}-description`, '');
    await click(button(en.expenses.send));
    expect(create.action).not.toHaveBeenCalled();
    expect([1, 2, 3].map((n) => says(n, P.amount))).toEqual([true, true, false]);
    expect([1, 2, 3].map((n) => says(n, P.description))).toEqual([false, true, false]);
    expect(document.activeElement?.id).toBe(`${spend(1)}-amount`);
    expect(document.body.textContent).toContain('3 things are missing.');
    // What is put right is no longer said, while the rest is.
    await type(`${spend(1)}-amount`, '90');
    expect([1, 2].map((n) => says(n, P.amount))).toEqual([false, true]);
    expect(document.body.textContent).toContain('2 things are missing.');
  });

  it('gives the one spend left no way to be taken off, and the keyboard goes to Add', async () => {
    await click(button(en.expenses.removeSpend, at(1)));
    expect(document.activeElement).toBe(button(en.expenses.removeSpend, at(2)));
    await click(button(en.expenses.removeSpend, at(2)));
    expect(document.activeElement?.textContent).toBe(en.expenses.addSpend);
    expect(button(en.expenses.removeSpend, at(3)).closest('.hidden')).not.toBeNull();
  });

  it('is not sent without a spend', async () => {
    for (const n of [1, 2, 3]) await click(button(en.expenses.removeSpend, at(n)));
    await click(button(en.expenses.send));
    expect(create.action).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(P.spends);
    expect(document.activeElement?.textContent).toBe(en.expenses.addSpend);
  });

  it('sums the spends as they are typed', async () => {
    expect(document.body.textContent).toContain('3 spends₹300.00');
    await type(`${spend(1)}-amount`, '1,240.50');
    expect(document.body.textContent).toContain('3 spends₹1,440.50');
  });
});

describe('an amount typed with a comma', () => {
  it('stays as it was typed and says how to write it, and is never kept as ten times as much', async () => {
    await type(`${spend(1)}-amount`, '640,50');
    await type(`${spend(2)}-amount`, '1,25,000');
    await save();
    expect(says(1, 'Write 640.50, with a point.')).toBe(true);
    expect((document.getElementById(`${spend(1)}-amount`) as HTMLInputElement).value).toBe(
      '640,50',
    );
    expect(says(2, 'Write')).toBe(false);
    expect(create.action).not.toHaveBeenCalled();
    await type(`${spend(1)}-amount`, '640.50');
    await save();
    expect(create.action.mock.calls[0]?.[0]).toMatchObject({
      lines: [{ amount: '640.50' }, { amount: '125000.00' }, { amount: '100.00' }],
    });
  });
});
