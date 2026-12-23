// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

/** What the next search answers. */
const next = vi.hoisted((): { answer: unknown } => ({ answer: undefined }));
vi.mock('../../actions/catalogue', () => ({ listItems: () => Promise.resolve(next.answer) }));

const { ItemPicker } = await import('./item-picker');

const NONE = 'No item has this name or code.';
const found = (...names: string[]) => ({
  ok: true,
  data: { items: names.map((name) => ({ id: name, name, sku: 'C-1' })), nextCursor: null },
});

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <ItemPicker
          id="item"
          label="Item"
          helper="Type a name"
          noneFound={NONE}
          chooseLabel="Add"
          chooseFor={(item) => `Add ${item.name}`}
          onChoose={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});

async function search(text: string, answer: unknown): Promise<void> {
  next.answer = answer;
  const box = host.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, text);
    box?.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
  });
}
const FAILED = { ok: false, error: 'internal' };

describe('the item picker', () => {
  it('shows only the error when a search fails after one that found nothing', async () => {
    await search('pump', found());
    expect(host.textContent).toContain(NONE);
    await search('pumps', FAILED);
    expect(host.textContent).toContain(en.errors.internal);
    expect(host.textContent).not.toContain(NONE);
    // The next search that is answered shows its own result alone.
    await search('pump set', found());
    expect(host.textContent).toContain(NONE);
    expect(host.textContent).not.toContain(en.errors.internal);
  });

  it('offers no item of the search before one that failed', async () => {
    await search('cable', found('Cable 4 mm'));
    expect(host.querySelectorAll('li')).toHaveLength(1);
    await search('cables', FAILED);
    expect(host.querySelectorAll('li')).toHaveLength(0);
  });
});
