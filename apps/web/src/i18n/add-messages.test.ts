import { describe, expect, it } from 'vitest';
import { withMessages } from './add-messages';

describe('the words of a screen added to the shell’s (WEB-1)', () => {
  it('keep every part of a group both hold a part of', () => {
    expect(
      withMessages(
        { shell: { menu: 'Menu' }, auth: { home: { signOut: 'Sign out' } } },
        { auth: { changePassword: { submit: 'Save' } }, leads: { add: 'Add a lead' } },
      ),
    ).toEqual({
      shell: { menu: 'Menu' },
      auth: { home: { signOut: 'Sign out' }, changePassword: { submit: 'Save' } },
      leads: { add: 'Add a lead' },
    });
  });
});
