// @vitest-environment jsdom
import { toast } from '@shakti/ui';
import { useState, type ComponentType } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { usePart } from './use-part';

// A dialog fetched with its first press: with no signal the page stays and says so, and the next
// press asks again.

type Dialog = ComponentType<{ name: string }>;
const load = vi.fn<() => Promise<Dialog>>();
const ask = () => load();

function Page() {
  const { Part, open } = usePart(ask);
  const [name, setName] = useState<string>();
  return (
    <main>
      <p>The page</p>
      <button
        type="button"
        onClick={(event) => {
          open([event.currentTarget], () => {
            setName('Ramesh');
          });
        }}
      >
        Open
      </button>
      <button type="button">Elsewhere</button>
      {name === undefined || Part === undefined ? null : <Part name={name} />}
    </main>
  );
}

const text = () => document.body.textContent;

afterEach(async () => {
  await unmount();
  load.mockReset();
  vi.restoreAllMocks();
});

describe('a dialog that comes with its first press', () => {
  it('says so when it cannot come, leaves the page, and is asked for again', async () => {
    const said = vi.spyOn(toast, 'error');
    load.mockRejectedValueOnce(new Error('no signal'));
    load.mockResolvedValue(({ name }) => <p>Dialog of {name}</p>);
    await mount(<Page />);
    await click(button('Open'));
    await settled();
    expect(said).toHaveBeenCalledWith(en.common.openFailed);
    expect(text()).toContain('The page');
    expect(text()).not.toContain('Dialog of');
    await click(button('Open'));
    await settled();
    expect(text()).toContain('Dialog of Ramesh');
  });

  it('stays shut when it comes after the person went elsewhere', async () => {
    let come: (dialog: Dialog) => void = () => undefined;
    load.mockReturnValue(new Promise((resolve) => (come = resolve)));
    await mount(<Page />);
    await click(button('Open'));
    await click(button('Elsewhere'));
    come(({ name }) => <p>Dialog of {name}</p>);
    await settled();
    expect(text()).not.toContain('Dialog of');
  });
});
