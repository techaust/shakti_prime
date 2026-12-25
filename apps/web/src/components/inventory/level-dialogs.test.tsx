// @vitest-environment jsdom
import type { ReorderRuleRowDto, StockItemDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  boxOf,
  button,
  choose,
  click,
  heldAction,
  mount,
  select,
  settled,
  typeIn,
  unmount,
} from '../../testing/mount';
import { LevelDialog } from './level-dialogs';

// A reorder level is saved as the form showed it: one a colleague set meanwhile is told first,
// what was typed stays, and the next press is of what was told.

const actions = vi.hoisted(() => ({ setReorderRule: vi.fn(), removeReorderRule: vi.fn() }));
vi.mock('../../actions/purchase-orders', () => actions);

const words = en.inventory.level;
const none = { reorderLevel: null, reorderQty: null };
const item: StockItemDto = {
  id: '01990000-0000-7000-8000-000000000001',
  sku: 'CAB-006',
  name: 'Cable 6 sq mm',
  unit: 'metre',
  category: 'cable',
  isSerialTracked: false,
  isActive: true,
};
const rule: ReorderRuleRowDto = {
  id: 'rule',
  entityId: 1,
  itemId: item.id,
  warehouseId: 'north',
  hubName: 'North godown',
  reorderLevel: '10.000',
  reorderQty: '100.000',
};
const refusal = (now: object) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: ['reorderLevel'],
    by: { kind: 'person', name: 'Bina Rao' },
    at: '2026-12-24T05:00:00.000Z',
    now,
  },
});

let save: ReturnType<typeof heldAction>;
const onSaved = vi.fn();
beforeEach(() => {
  save = heldAction();
  actions.setReorderRule.mockImplementation(save.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const open = (rules: ReorderRuleRowDto[]) =>
  mount(
    <LevelDialog
      entityId={1}
      item={item}
      hubs={[
        { id: 'north', name: 'North godown' },
        { id: 'south', name: 'South godown' },
      ]}
      rules={rules}
      returnFocusTo={() => []}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
  );
const sent = (press: number) => save.action.mock.calls[press]?.[0];
const notice = () => document.querySelector('[role="group"][aria-labelledby$="-title"]');

describe('the reorder level of an item', () => {
  it('tells a level a colleague set, keeps what was typed, and is saved over it by the next press', async () => {
    await open([rule]);
    await typeIn(boxOf('level-qty'), '250');
    await click(button(words.save));
    expect(sent(0)).toMatchObject({
      reorderLevel: '10',
      reorderQty: '250',
      seen: { reorderLevel: '10.000', reorderQty: '100.000' },
    });
    const now = { reorderLevel: '40.000', reorderQty: '100.000' };
    await save.answer(0, refusal(now));
    await settled();
    expect(document.activeElement).toBe(notice());
    expect(notice()?.textContent).toContain('Bina Rao');
    expect(notice()?.textContent).toMatch(/Reorder level.*10.*40/);
    // The box nobody wrote in follows the colleague; the one written in stays.
    expect(boxOf('level-level').value).toBe('40');
    expect(boxOf('level-qty').value).toBe('250');
    expect(onSaved).not.toHaveBeenCalled();
    await click(button(words.save));
    expect(sent(1)).toMatchObject({ reorderLevel: '40', reorderQty: '250', seen: now });
    await save.answer(1, { ok: true, data: {} });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('sends that a hub had no level, and tells one hub’s change of no other', async () => {
    await open([]);
    await typeIn(boxOf('level-level'), '5');
    await typeIn(boxOf('level-qty'), '50');
    await click(button(words.save));
    expect(sent(0)).toMatchObject({ warehouseId: 'north', seen: none });
    await save.answer(0, refusal({ reorderLevel: '40.000', reorderQty: null }));
    await settled();
    expect(notice()?.textContent).toContain('40');
    await choose(select('level-hub'), 'south');
    expect(notice()).toBeNull();
    expect(boxOf('level-level').value).toBe('');
    await typeIn(boxOf('level-level'), '7');
    await typeIn(boxOf('level-qty'), '70');
    await click(button(words.save));
    expect(sent(1)).toMatchObject({ warehouseId: 'south', seen: none });
  });
});
