// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acted, mount, unmount } from '../../testing/mount';
import { BarRoom } from './bar-room';

// The room a page keeps at its foot for a form's bar of buttons, which is higher with two buttons
// under one another: jsdom lays nothing out, so the bar's height is given here. How the two stand is
// in the journeys (`leads.spec.ts`).

const room = () => document.documentElement.style.getPropertyValue('--page-bar-room');

afterEach(unmount);

describe('the room for the bar of buttons', () => {
  it('is as high as the bar, again when the bar changes, and gone with the page', async () => {
    let measure: () => void = () => undefined;
    const watched: Element[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          measure = changed;
        }
        observe(part: Element) {
          watched.push(part);
        }
        disconnect = vi.fn();
      },
    );
    await mount(
      <div data-action-bar>
        <button type="button">Cancel</button>
        <button type="submit">Save</button>
        <BarRoom />
      </div>,
    );
    const bar = document.querySelector<HTMLElement>('[data-action-bar]');
    expect(watched).toEqual([bar]);
    for (const height of [65, 117]) {
      Object.defineProperty(bar, 'offsetHeight', { value: height, configurable: true });
      await acted(measure);
      expect(room()).toBe(`${String(height)}px`);
    }
    await unmount();
    expect(room()).toBe('');
    vi.unstubAllGlobals();
  });
});
