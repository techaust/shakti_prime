// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isPageKey } from './page-key';

/** Whether a key pressed on `target` is the page's own. */
function pressed(target: Element = document.body, init: KeyboardEventInit = {}): boolean {
  let own = false;
  const listen = (event: KeyboardEvent) => {
    own = isPageKey(event);
  };
  window.addEventListener('keydown', listen);
  target.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, ...init }));
  window.removeEventListener('keydown', listen);
  return own;
}

function put(tag: string, role?: string): HTMLElement {
  const element = document.body.appendChild(document.createElement(tag));
  if (role !== undefined) element.setAttribute('role', role);
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('isPageKey', () => {
  it('takes the first press of a key, and none of its repeats', () => {
    expect(pressed()).toBe(true);
    expect(pressed(document.body, { repeat: true })).toBe(false);
  });

  it('leaves the browser’s own keys and a box being typed in alone', () => {
    for (const held of ['ctrlKey', 'metaKey', 'altKey']) {
      expect(pressed(document.body, { [held]: true })).toBe(false);
    }
    expect(pressed(put('input'))).toBe(false);
    expect(pressed(put('textarea'))).toBe(false);
    expect(pressed(put('button'))).toBe(true);
  });

  it.each(['dialog', 'alertdialog', 'menu'])('rests while a %s is open', (role) => {
    put('div', role);
    expect(pressed()).toBe(false);
  });
});
