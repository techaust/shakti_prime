// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { useFormGuard } from './use-form-guard';

// On a slow line the guard's code comes after the form's: a press on a link in between waits for it
// and is asked about, so what was typed is never lost by being quick.

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const line = vi.hoisted(() => {
  let letThrough: () => void = () => undefined;
  const here = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  return { here, letThrough };
});
vi.mock('./leave-guard', async (original) => {
  await line.here;
  return original();
});

function Form() {
  const form = useRef<HTMLFormElement>(null);
  const guard = useFormGuard(form);
  return (
    <>
      <a href="/leads">Leads</a>
      <form ref={form} {...guard.boxes}>
        <input name="name" />
      </form>
      {guard.question}
    </>
  );
}

let host: HTMLElement;
let root: Root;
const wait = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });
const asked = () => document.querySelector('[role="dialog"], [role="alertdialog"]');

beforeEach(() => {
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
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

it('holds a link pressed before the guard is here, and asks about it then', async () => {
  const went = vi.fn();
  host.addEventListener('click', (event) => {
    if (!event.defaultPrevented) went();
    event.preventDefault();
  });
  const box = host.querySelector('input') ?? new HTMLInputElement();
  act(() => {
    box.focus();
    box.value = 'Kamla';
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait();
  act(() => {
    host.querySelector('a')?.click();
  });
  await wait();
  expect(went).not.toHaveBeenCalled();
  expect(asked()).toBeNull();

  line.letThrough();
  for (let tries = 0; asked() === null && tries < 400; tries += 1) await wait();
  expect(asked()).not.toBeNull();
  expect(went).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
  expect(box.value).toBe('Kamla');
});
