// @vitest-environment jsdom
import type { PrivacyItemDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, button, mount, settled, unmount } from '../../testing/mount';
import { ErasureChoices, type Chosen } from './erasure-choices';
import { EraseDialog } from './privacy-dialogs';

// jsdom lays nothing out and has no scrolling.
Element.prototype.scrollIntoView = () => undefined;

type Answer = ActionResult<{ left?: number; erasure?: { waiting: never[] } }>;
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
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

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
  namesAsker: false,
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
    await erase();
    expect(asked).toEqual([{ erase: [{ kind: 'note', count: 1 }], keep: [] }]);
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

describe('the last question', () => {
  const SEEN = {
    version: 'v1',
    choices: [{ kind: 'note' as const, recordId: NOTE.recordId, choice: 'keep' as const }],
  };

  it('sends what it showed, and reads the case again when that is no longer so', async () => {
    let [reads, saves] = [0, 0];
    await mount(
      <EraseDialog
        entityId={1}
        requestId="01a2a4b1-de10-7043-9c48-dc321fda95b7"
        person="Asha"
        joined={null}
        question={{
          chosen: { erase: [], keep: [{ kind: 'note', count: 1 }] },
          seen: SEEN,
          left: false,
          button: null,
        }}
        returnFocusTo={() => []}
        onClose={() => undefined}
        onSaved={() => (saves += 1)}
        onChanged={() => (reads += 1)}
      />,
    );
    await acted(() => document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click());
    const press = () =>
      acted(() => {
        button(en.privacy.dialogs.eraseSubmit).click();
      });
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
    expect([reads, saves]).toEqual([2, 0]);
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
