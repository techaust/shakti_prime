// @vitest-environment jsdom
import { PRIVACY_ITEMS_AT_ONCE, type PrivacyItemDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, button, mount, settled, unmount } from '../../testing/mount';
import { AT_ONCE, ErasureChoices, type Chosen } from './erasure-choices';
import { EraseDialog } from './privacy-dialogs';

// jsdom lays nothing out and has no scrolling.
Element.prototype.scrollIntoView = () => undefined;

const WAITS = { record: 'customer', count: 1, orderId: 'an order', orderNo: 'SE/12' };
type Answer = ActionResult<{
  left?: number;
  erasure?: { erased: Record<string, number>; waiting: (typeof WAITS)[] };
}>;
/** The answers of the saves under way, given when a test says so. */
const answers = vi.hoisted(() => [] as ((answer: Answer) => void)[]);
const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('../../actions/privacy', () => {
  const held = (input: unknown) => {
    sent.push(input);
    return new Promise<Answer>((resolve) => answers.push(resolve));
  };
  return { choosePrivacyItem: held, erasePrivacyRequest: held };
});
vi.mock('../../actions/dialling', () => ({ playRecording: undefined }));
vi.mock('../../actions/documents', () => ({ openDocument: undefined }));
const read = vi.hoisted(() => ({ times: 0 }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: () => {
      read.times += 1;
    },
  }),
}));

const NOTE: PrivacyItemDto = {
  kind: 'note',
  recordId: '01a2a4b1-de10-7043-9c48-000000000001',
  entityId: 1,
  at: '2026-11-20T05:00:00.000Z',
  closed: null,
  uploadedBy: null,
  text: 'Gate is on the left',
  detail: null,
  customer: null,
  owner: null,
  namesAsker: false,
  enquiry: null,
  answers: null,
  archives: false,
  order: null,
  choice: 'erase',
};

/** The page of a case with these records; what it returns holds each last question it opened. */
async function shown(items: readonly PrivacyItemDto[] = [NOTE]): Promise<Chosen[]> {
  const asked: Chosen[] = [];
  await mount(
    <ErasureChoices
      requestId="01a2a4b1-de10-7043-9c48-dc321fda95b7"
      entityId={1}
      items={items}
      companies={{}}
      others={false}
      left={false}
      onErase={(chosen) => {
        asked.push(chosen);
      }}
    />,
  );
  return asked;
}

const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);
const status = () => document.querySelector('[role="status"]')?.textContent;
const erase = () =>
  acted(() => {
    [...document.querySelectorAll('button')].at(-1)?.click();
  });

afterEach(async () => {
  answers.length = 0;
  sent.length = 0;
  read.times = 0;
  await unmount();
});

describe('a choice about a record', () => {
  it('is told as made, and the erasure asked for, only once it is saved', async () => {
    const asked = await shown();
    await acted(() => radio('keep')?.click());
    expect(radio('keep')?.checked).toBe(true);
    expect(status()).toBe(en.privacy.choices.saving);
    await erase();
    expect(asked).toEqual([]);

    answers[0]?.({ ok: true, data: { left: 0 } });
    await settled();
    expect(status()).toBe('You have chosen for every record.');
    await erase();
    expect(asked).toEqual([{ erase: [], keep: [{ kind: 'note', count: 1 }] }]);
  });

  it('goes back to what is saved when the save fails, before the erasure can be asked for', async () => {
    const asked = await shown();
    await acted(() => radio('keep')?.click());
    answers[0]?.({ ok: false, error: 'internal' });
    await settled();
    expect(radio('erase')?.checked).toBe(true);
    expect(document.querySelector('li [role="alert"]')?.textContent).toContain(en.errors.internal);
    // With no signal, reading the page again would lose it and the sentence with it.
    expect(read.times).toBe(0);
    await erase();
    expect(asked).toEqual([{ erase: [{ kind: 'note', count: 1 }], keep: [] }]);
  });

  it('goes back to the last that was saved, not to what the page was read with', async () => {
    const asked = await shown();
    await acted(() => radio('keep')?.click());
    answers[0]?.({ ok: true, data: { left: 0 } });
    await settled();
    await acted(() => radio('erase')?.click());
    answers[1]?.({ ok: false, error: 'internal' });
    await settled();
    expect(radio('keep')?.checked).toBe(true);
    await erase();
    expect(asked).toEqual([{ erase: [], keep: [{ kind: 'note', count: 1 }] }]);
  });

  it('is asked for beside the first record without one, which gets the focus', async () => {
    const other = { ...NOTE, recordId: '01a2a4b1-de10-7043-9c48-000000000002', choice: null };
    const asked = await shown([NOTE, other]);
    await erase();
    const [first, second] = document.querySelectorAll('li');
    expect(first?.textContent).not.toContain(en.privacy.choices.firstChoose);
    expect(second?.querySelector('[role="alert"]')?.textContent).toBe(
      en.privacy.choices.firstChoose,
    );
    expect(second?.contains(document.activeElement)).toBe(true);
    expect(asked).toEqual([]);
  });
});

/** So many notes, none with a choice, but for what `over` says of each. */
const notes = (count: number, over: (n: number) => Partial<PrivacyItemDto> = () => ({})) =>
  Array.from({ length: count }, (_, n) => ({
    ...NOTE,
    recordId: `01a2a4b1-de10-7043-9c48-1${String(n).padStart(11, '0')}`,
    text: `Note number ${String(n)}`,
    choice: null,
    ...over(n),
  }));
const focused = () => document.activeElement?.closest('li')?.textContent ?? '';

describe('the list of records', () => {
  it('is read again when a colleague chose on the same case, or a record is gone from it', async () => {
    await shown(notes(3));
    await acted(() => radio('keep')?.click());
    // Two are left here, and the answer says one: somebody else chose.
    answers[0]?.({ ok: true, data: { left: 1 } });
    await settled();
    expect(read.times).toBe(1);
    await acted(() => radio('erase')?.click());
    answers[1]?.({ ok: false, error: 'privacy_item_missing' });
    await settled();
    expect(read.times).toBe(2);
  });

  it('leads to the first record the viewer may choose about, however far down', async () => {
    await shown(notes(30, (n) => (n < 25 ? { closed: 'elsewhere' as const, text: null } : {})));
    await erase();
    expect(focused()).toContain('Note number 25');
    expect(focused()).toContain(en.privacy.choices.firstChoose);
  });

  it('gives the focus to the first record that Show more brought', async () => {
    await shown(notes(25));
    await acted(() => {
      button('Show 5 more').click();
    });
    expect(focused()).toContain('Note number 20');
    expect(document.querySelectorAll('li')).toHaveLength(25);
  });

  it('keeps the rest of a kind at one press once one has a choice, and never erases them so', async () => {
    const asked = await shown(notes(4, (n) => (n === 3 ? { closed: 'elsewhere' as const } : {})));
    const words = () => [...document.querySelectorAll('button')].map((b) => b.textContent);
    expect(words()).not.toContain('Keep the other 3');
    await acted(() => radio('erase')?.click());
    answers[0]?.({ ok: true, data: { left: 3 } });
    await settled();
    await acted(() => {
      button('Keep the other 2').click();
    });
    expect(sent[1]).toMatchObject({
      kind: 'note',
      choice: 'keep',
      recordIds: notes(3)
        .slice(1)
        .map((i) => i.recordId),
    });
    answers[1]?.({ ok: false, error: 'internal' });
    await settled();
    expect(status()).toBe('3 of 4 records still need a choice.');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(en.errors.internal);
    expect(asked).toEqual([]);
  });
});

describe('one press', () => {
  it('sends no more records than the command takes', () => {
    expect(AT_ONCE).toBe(PRIVACY_ITEMS_AT_ONCE);
  });
});

describe('the last question', () => {
  const REQUEST = {
    id: '01a2a4b1-de10-7043-9c48-dc321fda95b7',
    entityId: 1,
    subject: {
      kind: 'contact' as const,
      id: '01a2a4b1-de10-7043-9c48-dc321fda95b8',
      name: 'Asha',
      accountId: null,
    },
    subjectCustomer: 'Rao farm',
    subjectPhoneLast4: '0021',
    joinedCustomers: null,
  };
  const SEEN = {
    version: 'v1',
    choices: [{ kind: 'note' as const, recordId: NOTE.recordId, choice: 'keep' as const }],
  };

  const press = () =>
    acted(() => {
      button(en.privacy.dialogs.eraseSubmit).click();
    });
  const tick = () =>
    acted(() => document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click());
  /** The question open; `counts` holds how often it was saved, and the page read again. */
  async function question(): Promise<{ saves: number; reads: number }> {
    const counts = { saves: 0, reads: 0 };
    await mount(
      <EraseDialog
        request={REQUEST}
        question={{
          chosen: { erase: [], keep: [{ kind: 'note', count: 1 }] },
          page: {
            items: [],
            own: [],
            theirs: null,
            people: 1,
            others: [],
            orders: [],
            version: 'v1',
          },
          seen: SEEN,
          left: false,
          button: null,
        }}
        returnFocusTo={() => []}
        onClose={() => undefined}
        onSaved={() => (counts.saves += 1)}
        onChanged={() => (counts.reads += 1)}
      />,
    );
    return counts;
  }

  it('says which person of that name it is, and sends nothing before the box is ticked', async () => {
    await question();
    expect(document.body.textContent).toContain(
      'Asha (on the customer Rao farm, phone ending 0021)',
    );
    await press();
    expect(sent).toEqual([]);
    expect(document.body.textContent).toContain(en.privacy.dialogs.eraseConfirmMissing);
  });

  it.each([
    [{ erased: { people: 1 }, waiting: [WAITS] }, en.privacy.dialogs.erasedWaiting],
    [{ erased: { people: 1, notes: 0 }, waiting: [] }, en.privacy.dialogs.erased],
    [{ erased: {}, waiting: [] }, en.privacy.dialogs.erasedNothing],
  ])('says what came of it: %j', async (erasure, words) => {
    const said = vi.spyOn(toast, 'success').mockImplementation(() => undefined);
    const counts = await question();
    await tick();
    await press();
    answers[0]?.({ ok: true, data: { erasure } });
    await settled();
    expect(said.mock.calls).toEqual([[words]]);
    expect(counts.saves).toBe(1);
    said.mockRestore();
  });

  it('sends what it showed, and reads the case again when that is no longer so', async () => {
    const counts = await question();
    await tick();
    const refusals = [
      'privacy_erasure_changed',
      'privacy_erasure_choices_missing',
      'internal',
    ] as const;
    for (const [n, error] of refusals.entries()) {
      await press();
      answers[n]?.({ ok: false, error });
      await settled();
      expect(document.querySelector('[role="alert"]')?.textContent).toContain(en.errors[error]);
    }
    // Only the first two say that the case is not as it was.
    expect(counts).toEqual({ reads: 2, saves: 0 });
    expect(sent).toEqual(
      Array.from({ length: 3 }, () => ({
        entityId: 1,
        requestId: '01a2a4b1-de10-7043-9c48-dc321fda95b7',
        confirm: true,
        seen: SEEN,
      })),
    );
  });
});
