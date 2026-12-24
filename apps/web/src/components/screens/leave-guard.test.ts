import { describe, expect, it } from 'vitest';
import { leavingHref, type LinkPress, type PressedLink } from './leave-guard';

// Which presses on a link take the person off a screen that holds unsaved work. The question
// itself, and the browser's Back, are driven by the My expenses journey (e2e/expenses.spec.ts).
const here = new URL('https://bos.example.in/expenses?company=1');
const plain: LinkPress = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
};
const link = (href: string, more: Partial<PressedLink> = {}): PressedLink => ({
  href,
  target: '',
  download: false,
  ...more,
});

describe('a press on a link while work is unsaved', () => {
  it('leaves for another page of the app', () => {
    expect(leavingHref(plain, link('https://bos.example.in/hr/leave?x=1#own'), here)).toBe(
      '/hr/leave?x=1#own',
    );
    expect(leavingHref(plain, link('/home'), here)).toBe('/home');
    expect(leavingHref(plain, link('/expenses?company=2', { target: '_self' }), here)).toBe(
      '/expenses?company=2',
    );
  });

  it('stays when the press opens another tab or window, or a download', () => {
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) {
      expect(leavingHref({ ...plain, [key]: true }, link('/home'), here)).toBeUndefined();
    }
    expect(leavingHref({ ...plain, button: 1 }, link('/home'), here)).toBeUndefined();
    expect(leavingHref(plain, link('/home', { target: '_blank' }), here)).toBeUndefined();
    expect(leavingHref(plain, link('/home', { download: true }), here)).toBeUndefined();
  });

  it('stays for a place on this page, and leaves another site to the browser', () => {
    expect(leavingHref(plain, link('/expenses?company=1#main'), here)).toBeUndefined();
    expect(leavingHref(plain, link('https://example.com/home'), here)).toBeUndefined();
    expect(leavingHref(plain, link('mailto:hr@example.in'), here)).toBeUndefined();
    expect(leavingHref(plain, link('http://'), here)).toBeUndefined();
  });
});
