// @vitest-environment jsdom
import { useState, type ComponentType } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, mount, press, settled, unmount } from '../../testing/mount';
import { asked } from './asked';

// A dialog fetched at the press, on a line that comes and goes.

const { said } = vi.hoisted(() => ({ said: vi.fn() }));
vi.mock('@shakti/ui', async (original) => ({
  ...(await original<object>()),
  toast: { error: said },
}));

const NOT_OPENED =
  'The question did not open. Check your signal and try again. If that does not help, refresh the page.';

function Lender({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <div role="dialog" aria-label={`Edit ${name}`}>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

const dialog = () => document.querySelector('[role="dialog"]');
const coming = () => document.querySelector('[role="status"]');

/** A screen with one button, which opens the dialog; the fetch is the test's. */
function screenWith(load: () => Promise<ComponentType<Parameters<typeof Lender>[0]>>) {
  const LenderDialog = asked(load);
  return function Screen() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
        >
          Edit
        </button>
        {open ? (
          <LenderDialog
            name="First bank"
            onClose={() => {
              setOpen(false);
            }}
          />
        ) : null}
      </>
    );
  };
}

afterEach(async () => {
  await unmount();
  said.mockClear();
});

describe('a dialog fetched at the press', () => {
  it('leaves the page as it is with no signal, says so, and is fetched again at the next press', async () => {
    const load = vi
      .fn<() => Promise<typeof Lender>>()
      .mockRejectedValueOnce(new Error('no signal'))
      .mockRejectedValueOnce(new Error('no signal'))
      .mockResolvedValue(Lender);
    const Screen = screenWith(load);
    await mount(<Screen />);
    expect(load).not.toHaveBeenCalled();

    for (const time of [1, 2]) {
      await click(button('Edit'));
      await settled();
      expect(said).toHaveBeenCalledTimes(time);
      expect(said).toHaveBeenLastCalledWith(NOT_OPENED);
      expect(dialog()).toBeNull();
      expect(coming()).toBeNull();
      expect(document.activeElement).toBe(button('Edit'));
    }

    await click(button('Edit'));
    await settled();
    expect(dialog()?.getAttribute('aria-label')).toBe('Edit First bank');
    expect(said).toHaveBeenCalledTimes(2);

    // Here once, it opens at once.
    await click(button('Close'));
    await click(button('Edit'));
    expect(dialog()).not.toBeNull();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('says that it is coming, and Escape calls it off', async () => {
    let arrive: (part: typeof Lender) => void = () => undefined;
    const Screen = screenWith(() => new Promise((resolve) => (arrive = resolve)));
    await mount(<Screen />);
    await click(button('Edit'));
    expect(coming()?.textContent).toBe('The question is opening');
    await press('Escape');
    expect(coming()).toBeNull();
    arrive(Lender);
    await settled();
    // It came after all, and nobody waits for it.
    expect(dialog()).toBeNull();
    expect(said).not.toHaveBeenCalled();
  });

  it('gives the focus back to the button that opened it, however it was closed', async () => {
    const Screen = screenWith(() => Promise.resolve(Lender));
    await mount(<Screen />);
    // The first time it is fetched, the second time it is here.
    for (const time of ['first', 'second']) {
      button('Edit').focus();
      await click(button('Edit'));
      await settled();
      button('Close').focus();
      await click(button('Close'));
      await settled();
      expect(document.activeElement, time).toBe(button('Edit'));
    }
  });

  it('comes alone: a second one asked with the keyboard meanwhile is left out', async () => {
    const arrive: (() => void)[] = [];
    const load = () =>
      new Promise<typeof Lender>((resolve) => {
        arrive.push(() => {
          resolve(Lender);
        });
      });
    const First = screenWith(load);
    const Second = screenWith(load);
    await mount(
      <>
        <First />
        <Second />
      </>,
    );
    const edits = [...document.querySelectorAll('button')];
    for (const edit of edits) await click(edit);
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    for (const here of arrive) here();
    await settled();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    // And it can be asked for once the first one is closed.
    await click(button('Close'));
    await click(edits[1] ?? button('Edit'));
    for (const here of arrive) here();
    await settled();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });

  it('is not fetched while it stands on the page closed', async () => {
    const load = vi.fn(() =>
      Promise.resolve(({ open }: { open: boolean; onOpenChange: (open: boolean) => void }) =>
        open ? <div role="dialog" /> : null,
      ),
    );
    const Pick = asked(load);
    await mount(<Pick open={false} onOpenChange={() => undefined} />);
    await settled();
    expect(load).not.toHaveBeenCalled();
    await unmount();
    await mount(<Pick open onOpenChange={() => undefined} />);
    await settled();
    expect(dialog()).not.toBeNull();
  });
});
