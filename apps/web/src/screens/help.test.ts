import { describe, expect, it } from 'vitest';
import { helpScreenOf } from '../help/registry';
import { isHelpShortcut, SCREENS_WITH_OWN_HELP_KEY } from './help';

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
    expect(isHelpShortcut(key(), false, 'leads')).toBe(true);
  });

  it('leaves other keys, and ? with Ctrl, Alt or the command key, to the browser', () => {
    expect(isHelpShortcut(key({ key: '/' }), false, 'leads')).toBe(false);
    expect(isHelpShortcut(key({ ctrlKey: true }), false, 'leads')).toBe(false);
    expect(isHelpShortcut(key({ metaKey: true }), false, 'leads')).toBe(false);
    expect(isHelpShortcut(key({ altKey: true }), false, 'leads')).toBe(false);
  });

  it('leaves ? to a screen that used it, and to another open dialog', () => {
    expect(isHelpShortcut(key({ defaultPrevented: true }), false, 'leads')).toBe(false);
    expect(isHelpShortcut(key(), true, 'leads')).toBe(false);
  });

  it('leaves ? to the Converting workspace, whose ? lists its keys, on every page under it', () => {
    expect(SCREENS_WITH_OWN_HELP_KEY).toEqual(['converting']);
    for (const path of ['/converting', '/converting/0199']) {
      expect(isHelpShortcut(key(), false, helpScreenOf(path))).toBe(false);
    }
    expect(isHelpShortcut(key(), false, helpScreenOf('/calling'))).toBe(true);
    expect(isHelpShortcut(key(), false, helpScreenOf('/profile'))).toBe(true);
  });
});
