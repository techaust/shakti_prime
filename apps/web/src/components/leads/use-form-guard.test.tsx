// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { unsavedParts } from '../screens/unsaved';
import { askFirst } from './ask-first';
import { useFormGuard } from './use-form-guard';

// What a person typed and did not save is asked about before it is lost, and nothing else is.

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

function Form() {
  const form = useRef<HTMLFormElement>(null);
  const guard = useFormGuard(form);
  return (
    <>
      <form ref={form} {...guard.boxes}>
        <input name="name" />
        <input name="phone" />
        <input name="agreed" type="checkbox" />
        <button type="button" onClick={guard.saved}>
          Saved
        </button>
      </form>
      {guard.question}
    </>
  );
}

let host: HTMLElement;
let root: Root;
const box = (name: string) =>
  host.querySelector<HTMLInputElement>(`[name="${name}"]`) ?? new HTMLInputElement();
const wait = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });
async function type(name: string, words: string) {
  act(() => {
    box(name).focus();
    box(name).value = words;
    box(name).dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait();
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Form />
      </NextIntlClientProvider>,
    );
  });
  await wait();
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe('a form that asks before it is left', () => {
  it('asks while a box differs, and no more once it is as it was', async () => {
    const go = vi.fn();
    await type('name', 'Kamla');
    expect(unsavedParts.size).toBe(1);
    act(() => {
      askFirst(go);
    });
    // The question's own code comes when it is first needed.
    const asked = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
    for (let tries = 0; asked() === null && tries < 200; tries += 1) await wait();
    expect(asked()).not.toBeNull();
    expect(go).not.toHaveBeenCalled();

    await type('name', '');
    expect(unsavedParts.size).toBe(0);
    act(() => {
      askFirst(go);
    });
    expect(go).toHaveBeenCalledOnce();
  });

  it('takes a number the screen filled in for what stood there', async () => {
    box('phone').value = '98765 43210';
    await type('name', 'K');
    await type('name', '');
    expect(unsavedParts.size).toBe(0);
    expect(box('phone').value).toBe('98765 43210');
  });

  it('counts a tick, and asks nothing once the form is saved', async () => {
    await act(async () => {
      box('agreed').focus();
      box('agreed').click();
      await Promise.resolve();
    });
    await wait();
    expect(unsavedParts.size).toBe(1);
    act(() => {
      host.querySelector('button')?.click();
    });
    await wait();
    expect(unsavedParts.size).toBe(0);
    // What was saved is where the next change is counted from.
    await type('name', 'Rakesh');
    expect(unsavedParts.size).toBe(1);
  });
});
