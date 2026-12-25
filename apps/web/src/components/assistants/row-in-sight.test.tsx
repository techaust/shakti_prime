// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { button, click, mount, unmount } from '../../testing/mount';
import { useRowInSight } from './row-in-sight';

// A list of ten rows, 100 px each, in a box 300 px high.

function List({ first }: { first?: string }) {
  const [open, setOpen] = useState(first);
  useRowInSight(open);
  return (
    <section tabIndex={-1} aria-label="List">
      {['r1', 'r5', 'r6', 'elsewhere'].map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            setOpen(id);
          }}
        >
          Open {id}
        </button>
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <a key={i} href="#x" data-beside-row={`r${String(i)}`}>
          Row
        </a>
      ))}
    </section>
  );
}

vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
  const row = /^r(\d)$/.exec(this.getAttribute('data-beside-row') ?? '')?.[1];
  const box = document.querySelector('section');
  const top = row === undefined ? 0 : Number(row) * 100 - (box?.scrollTop ?? 0);
  return new DOMRect(0, top, 300, row === undefined ? 300 : 100);
});

afterEach(unmount);

const scrolled = () => document.querySelector('section')?.scrollTop;

it('moves the list just far enough to show the open row, down and up again', async () => {
  await mount(<List first="r6" />);
  expect(scrolled()).toBe(400);
  await click(button('Open r5'));
  expect(scrolled()).toBe(400);
  await click(button('Open r1'));
  expect(scrolled()).toBe(100);
});

it('brings the row above the edge of the window, where the list goes on under it', async () => {
  vi.stubGlobal('innerHeight', 250);
  await mount(<List first="r6" />);
  vi.unstubAllGlobals();
  // Its foot is at 700, and 250 px are in sight.
  expect(scrolled()).toBe(450);
});

it('leaves the list alone when nothing is open, or the open item is not in it', async () => {
  await mount(<List />);
  expect(scrolled()).toBe(0);
  await click(button('Open elsewhere'));
  expect(scrolled()).toBe(0);
});
