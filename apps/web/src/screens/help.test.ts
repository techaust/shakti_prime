import { describe, expect, it } from 'vitest';
import { isHelpShortcut } from './help';

const key = (over: Partial<Parameters<typeof isHelpShortcut>[0]> = {}) => ({
  key: '?',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  defaultPrevented: false,
  target: null,
  ...over,
});

describe('isHelpShortcut (HP1)', () => {
  it('opens the help on ? alone', () => {
    expect(isHelpShortcut(key(), false)).toBe(true);
  });

  it('leaves other keys, and ? with Ctrl, Alt or the command key, to the browser', () => {
    expect(isHelpShortcut(key({ key: '/' }), false)).toBe(false);
    expect(isHelpShortcut(key({ ctrlKey: true }), false)).toBe(false);
    expect(isHelpShortcut(key({ metaKey: true }), false)).toBe(false);
    expect(isHelpShortcut(key({ altKey: true }), false)).toBe(false);
  });

  it('leaves ? to a screen that used it, and to another open dialog', () => {
    expect(isHelpShortcut(key({ defaultPrevented: true }), false)).toBe(false);
    expect(isHelpShortcut(key(), true)).toBe(false);
  });
});
