// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { ReadyDialog, type DispatchFacts } from './dispatch-dialogs';

// Mark ready asks when goods stay behind, by name and quantity, and sends what it named (W21).

const actions = vi.hoisted(() => ({
  readyDispatch: vi.fn(),
  cancelDispatch: vi.fn(),
  deliverDispatch: vi.fn(),
  departDispatch: vi.fn(),
  recordEwayBill: vi.fn(),
}));
vi.mock('../../actions/dispatch', () => actions);
vi.mock('../files/send-file', () => ({ sendFile: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const dispatch: DispatchFacts = {
  id: '01990000-0000-7000-8000-000000000001',
  entityId: 1,
  dispatchNo: 41,
  kind: 'delivery',
  vehicleNo: null,
  driverName: null,
  driverPhone: null,
  challanNo: null,
  picked: [{ lineId: '01990000-0000-7000-8000-000000000002', qty: '1.000' }],
  left: [],
};
const LEFT: DispatchFacts['left'] = [
  {
    lineId: '01990000-0000-7000-8000-000000000003',
    qty: '1.000',
    item: 'Inverter 3 kW',
    words: '1 piece',
  },
  {
    lineId: '01990000-0000-7000-8000-000000000004',
    qty: '6.000',
    item: 'Solar panel 540 W',
    words: '6 pieces',
  },
];
const show = (facts: DispatchFacts) =>
  mount(
    <ReadyDialog
      dispatch={facts}
      returnFocusTo={() => []}
      onClose={() => undefined}
      onDone={() => undefined}
    />,
  );

afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

describe('Mark ready', () => {
  it('names what does not leave, and sends exactly that', async () => {
    const ready = heldAction();
    actions.readyDispatch.mockImplementation(ready.action);
    await show({ ...dispatch, left: LEFT });
    await settled();
    const said = document.body.textContent;
    expect(said).toContain('Mark dispatch 41 ready without everything?');
    expect(said).toContain('Inverter 3 kW1 piece');
    expect(said).toContain('Solar panel 540 W6 pieces');
    expect(said).toContain('It stays held for the order, for another dispatch.');
    await click(button('Mark ready without it'));
    expect(ready.action.mock.calls[0]?.[0]).toMatchObject({
      without: LEFT.map(({ lineId, qty }) => ({ lineId, qty })),
    });
  });

  it('asks nothing of a dispatch that is picked whole', async () => {
    const ready = heldAction();
    actions.readyDispatch.mockImplementation(ready.action);
    await show(dispatch);
    await settled();
    expect(document.body.textContent).not.toContain('without');
    await click(button('Mark ready'));
    expect(ready.action.mock.calls[0]?.[0]).toMatchObject({ without: [] });
  });
});
