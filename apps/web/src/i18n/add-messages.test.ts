import { describe, expect, it } from 'vitest';
import { addWords } from './add-messages';
import { pickMessages } from './client-messages';

describe('the words of a screen added to the shell’s (WEB-1)', () => {
  it('keep every part of a group both hold a part of', () => {
    expect(
      addWords(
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

describe('the words picked for a part of the app', () => {
  const all = {
    calling: { near: { today: 'today' }, nearDay: { tomorrow: 'Tomorrow' }, title: 'Calling' },
    signal: { title: 'There is no signal' },
  };

  it('hold each part named of one group', () => {
    expect(pickMessages(all, ['calling.near', 'calling.nearDay', 'signal'])).toEqual({
      calling: { near: { today: 'today' }, nearDay: { tomorrow: 'Tomorrow' } },
      signal: { title: 'There is no signal' },
    });
  });

  it('hold the whole group where it is named beside a part of it, in either order', () => {
    expect(pickMessages(all, ['calling', 'calling.near'])).toEqual({ calling: all.calling });
    expect(pickMessages(all, ['calling.near', 'calling'])).toEqual({ calling: all.calling });
  });
});
