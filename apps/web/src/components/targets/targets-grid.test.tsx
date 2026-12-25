// @vitest-environment jsdom
import type { TargetMetric, TargetsGridDto } from '@shakti/contracts';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acted, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { TargetsGrid } from './targets-grid';

// What an answer changes in the grid while the person goes on typing in it
// (docs/runs/phase7/vs-insight.md point 9).

const setTarget = vi.hoisted(() => vi.fn());
vi.mock('../../actions/targets', () => ({ setTarget }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// jsdom lays nothing out, so there is no size to watch.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const CALLER = '01990000-0000-7000-8000-000000000001';

/** The grid as the server reads it, with these targets set. */
const grid = (targets: Partial<Record<TargetMetric, number>> = {}): TargetsGridDto => ({
  entityId: 1,
  period: 'month',
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  lastStartsOn: '2026-11-01',
  gone: null,
  truncated: false,
  history: [],
  rows: [
    {
      id: CALLER,
      name: 'Neha Verma',
      scope: 'caller',
      teamId: '01990000-0000-7000-8000-000000000002',
      cells: (['calls', 'qualified', 'orders', 'kw'] as const).map((metric) => ({
        metric,
        target: targets[metric] ?? null,
        actual: 0,
        fraction: null,
        behind: false,
        lastTarget: null,
      })),
    },
  ],
});

let save: ReturnType<typeof heldAction>;

/** The page is read again and the grid is given what it says now. */
const readAgain = (data: TargetsGridDto) =>
  acted(() => {
    window.dispatchEvent(new CustomEvent('read-again', { detail: data }));
  });

function Page() {
  const [data, setData] = useState(() => grid());
  useEffect(() => {
    const read = (event: Event) => {
      setData((event as CustomEvent<TargetsGridDto>).detail);
    };
    window.addEventListener('read-again', read);
    return () => {
      window.removeEventListener('read-again', read);
    };
  }, []);
  return (
    <TargetsGrid
      data={data}
      chosen={{ company: '', period: 'month', which: 'current' }}
      companies={[]}
      days={{
        company: 'Shakti Supreme',
        words: 'December 2026',
        lastWords: 'November',
        start: '01-12-2026',
        lastStart: '01-11-2026',
      }}
      tabs={null}
      bars={{}}
      nobody={null}
      changedLately={null}
    />
  );
}

const box = (metric: TargetMetric): HTMLInputElement => {
  const found = document.getElementById(`target-${CALLER}-${metric}`);
  if (!(found instanceof HTMLInputElement)) throw new Error(`no box for ${metric}`);
  return found;
};
const type = (metric: TargetMetric, text: string) =>
  acted(() => {
    const el = box(metric);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const saveButtons = () =>
  [...document.querySelectorAll('button')].filter((b) => b.textContent.startsWith('Save '));
const saved = (call: number) => save.answer(call, { ok: true, data: {} });

beforeEach(async () => {
  save = heldAction();
  setTarget.mockImplementation(save.action);
  await mount(<Page />);
  // Two boxes that can be saved and one that cannot, sent together.
  await type('qualified', '60');
  await type('kw', '12.5');
  await type('orders', 'many');
  const [button] = saveButtons();
  if (button === undefined) throw new Error('no Save button');
  expect(button.textContent).toBe('Save 3 changes');
  await click(button);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('the Targets grid while its boxes are saved', () => {
  it('has nothing left once the box that was wrong is emptied, before and after the new read', async () => {
    await saved(0);
    await saved(1);
    await settled();
    expect(saveButtons().map((b) => b.textContent)).toEqual(['Save 1 change']);
    expect(box('orders').getAttribute('aria-invalid')).toBe('true');
    await type('orders', '');
    expect(saveButtons()).toEqual([]);
    await readAgain(grid({ qualified: 60, kw: 12.5 }));
    expect(saveButtons()).toEqual([]);
    expect([box('qualified').value, box('kw').value, box('orders').value]).toEqual([
      '60',
      '12.5',
      '',
    ]);
  });

  it('says how to write a number whose comma stands for a point, and sends nothing of it', async () => {
    await saved(0);
    await saved(1);
    await settled();
    setTarget.mockClear();
    await type('orders', '7,5');
    const [button] = saveButtons();
    if (button === undefined) throw new Error('no Save button');
    await click(button);
    await settled();
    expect(setTarget).not.toHaveBeenCalled();
    const why = document.getElementById(`target-${CALLER}-orders-error`);
    expect(why?.textContent).toBe('Write 7.5, with a point.');
    expect(box('orders').value).toBe('7,5');
  });

  it('does not call a box wrong that was mended while the others were on their way', async () => {
    await type('orders', '40');
    await saved(0);
    await saved(1);
    await settled();
    expect(box('orders').value).toBe('40');
    expect(box('orders').getAttribute('aria-invalid')).toBeNull();
    expect(saveButtons().map((b) => b.textContent)).toEqual(['Save 1 change']);
  });

  it('keeps a saved target when the grid was read between two of the saves', async () => {
    await saved(0);
    await readAgain(grid({ qualified: 60 }));
    await saved(1);
    await settled();
    expect(box('kw').value).toBe('12.5');
    // The read that follows is the one that counts, whatever it says.
    await readAgain(grid({ qualified: 60, kw: 15 }));
    expect(box('kw').value).toBe('15');
  });
});
