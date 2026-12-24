// @vitest-environment jsdom
import type { PrivacyItemDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, mount, settled, unmount } from '../../testing/mount';
import { ErasureChoices, type Chosen } from './erasure-choices';

// jsdom lays nothing out and has no scrolling.
Element.prototype.scrollIntoView = () => undefined;

type Answer = ActionResult<{ left: number }>;
/** The answers of the saves under way, given when a test says so. */
const answers = vi.hoisted(() => [] as ((answer: Answer) => void)[]);
vi.mock('../../actions/privacy', () => ({
  choosePrivacyItem: () => new Promise<Answer>((resolve) => answers.push(resolve)),
}));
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
