import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import { vi } from 'vitest';
import en from '../../messages/en.json';

// Mounts a screen in jsdom with the real React, for what a rendered string cannot show: the keys,
// the focus and answers that come late. The test file starts with `// @vitest-environment jsdom`
// (jsdom comes with vitest) and replaces the server actions.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom lays nothing out, so it reports no boxes; the dialogs return focus only to what is shown.
Element.prototype.getClientRects = () => [new DOMRect(0, 0, 1, 1)] as unknown as DOMRectList;
// Nor does it scroll.
Element.prototype.scrollIntoView = () => undefined;
// Nor does it tell when a box changes size, which none does here.
globalThis.ResizeObserver = class {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
};

let root: Root | undefined;

const words = (screen: ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
    {screen}
  </NextIntlClientProvider>
);

/** Does something as React expects a test to: whatever it sets off has been shown when it ends. */
export const acted = (work: () => void): Promise<void> =>
  act(() => {
    work();
    return Promise.resolve();
  });

/** Lets React and the pending answers settle, the frame and the timer that move focus included. */
export async function settled(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 40)));
}

/** Shows the screen as the browser does after the page is ready. */
export async function mount(screen: ReactNode): Promise<void> {
  const page = document.body.appendChild(document.createElement('div'));
  await acted(() => {
    root = createRoot(page);
    root.render(words(screen));
  });
}

/** Draws the mounted screen again with other details, as its page does when they change. */
export const again = (screen: ReactNode): Promise<void> => acted(() => root?.render(words(screen)));

/** Shows the server's page first, does `early` before React takes it over, then lets it. */
export async function mountAfter(screen: ReactNode, early: () => void): Promise<void> {
  const page = document.body.appendChild(document.createElement('div'));
  page.innerHTML = renderToString(words(screen));
  early();
  await acted(() => {
    root = hydrateRoot(page, words(screen));
  });
}

/**
 * `mountAfter` for a screen with a part whose file the server has and the browser is still
 * fetching: `early` also makes the file late.
 */
export async function mountAfterWhole(screen: ReactNode, early: () => void): Promise<void> {
  const page = document.body.appendChild(document.createElement('div'));
  const { prelude } = await prerenderToNodeStream(words(screen));
  let html = '';
  for await (const part of prelude) html += String(part);
  page.innerHTML = html;
  early();
  await acted(() => {
    root = hydrateRoot(page, words(screen));
  });
}

/** Takes the screen away, as going to another page does. */
export async function unmount(): Promise<void> {
  await acted(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
}

/** Presses a key on whatever holds the focus; `repeat` as a key that is held down goes on. */
export async function press(key: string, repeat = false): Promise<void> {
  await acted(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
    );
  });
}

/** Focuses and clicks, as a pointer does. */
export async function click(element: HTMLElement): Promise<void> {
  await acted(() => {
    element.focus();
    element.click();
  });
}

/** Types into a box, as a keyboard does: the whole of its new value at once. */
export async function type(box: HTMLInputElement | HTMLTextAreaElement, text: string) {
  await acted(() => {
    box.focus();
    // React keeps a value of its own on the element, so the browser's setter is the one to use.
    const kind = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** Chooses an option of a select, as a person does. */
export async function choose(box: HTMLSelectElement, value: string) {
  await acted(() => {
    box.focus();
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** The control with this id. */
export function field(id: string): HTMLInputElement {
  const found = document.getElementById(id);
  if (!(found instanceof HTMLInputElement)) throw new Error(`no field "${id}"`);
  return found;
}

/** The choice with this id. */
export function select(id: string): HTMLSelectElement {
  const found = document.getElementById(id);
  if (!(found instanceof HTMLSelectElement)) throw new Error(`no choice "${id}"`);
  return found;
}

/** The button with exactly these words, inside `within` or the whole page. */
export function button(name: string, within: ParentNode = document): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find((b) => b.textContent === name);
  if (found === undefined) throw new Error(`no button "${name}"`);
  return found;
}

/** A server action whose answers the test gives when it chooses, in the order they were asked. */
export function heldAction<T>() {
  const waiting: ((answer: T) => void)[] = [];
  const action = vi.fn<(...sent: unknown[]) => Promise<T>>(
    () => new Promise((resolve) => void waiting.push(resolve)),
  );
  return {
    action,
    /** Answers the call with this place in the order, from 0. */
    async answer(call: number, answer: T): Promise<void> {
      await acted(() => {
        waiting[call]?.(answer);
      });
    },
  };
}

/** Types into a box, in place of what it held, as a person does. */
export async function typeIn(box: HTMLInputElement | HTMLTextAreaElement, text: string) {
  await acted(() => {
    box.focus();
    // React listens to its own setter, so the browser's one writes the text.
    const own = Object.getPrototypeOf(box) as object;
    Object.getOwnPropertyDescriptor(own, 'value')?.set?.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** The box with this name on the page. */
export function boxOf(id: string): HTMLInputElement {
  const found = document.getElementById(id);
  if (!(found instanceof HTMLInputElement)) throw new Error(`no box "${id}"`);
  return found;
}
