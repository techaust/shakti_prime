// @vitest-environment jsdom
import type { CommissionRuleRowDto, ReferralPartnerRowDto } from '@shakti/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { CommissionDialog } from './commission-dialog';

// A new commission rule ends the one the page showed, never one a colleague set since.

const setCommissionRule = vi.hoisted(() => vi.fn());
vi.mock('../../actions/crm-settings', () => ({ setCommissionRule }));

const words = en.pipelineSettings;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [ASHA, BINA] = [id(1), id(2)];
const rule = (n: number, over: Partial<CommissionRuleRowDto>): CommissionRuleRowDto => ({
  id: id(n),
  partnerId: ASHA,
  partnerName: 'Asha',
  basis: 'percent',
  amount: '2.00',
  trigger: 'order_confirmed',
  effectiveFrom: '2026-04-01',
  lastDay: null,
  ...over,
});
const RULES = [
  rule(10, {}),
  rule(11, { amount: '1.00', effectiveFrom: '2025-04-01', lastDay: '2026-03-31' }),
];
const partner = (accountId: string, name: string): ReferralPartnerRowDto => ({
  accountId,
  name,
  code: name.toUpperCase(),
  isActive: true,
});
const sent = () => setCommissionRule.mock.calls.at(-1)?.[0] as unknown;
const refused = (openRule: object) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: ['openRule'],
    by: { kind: 'person', name: 'Ravi' },
    at: null,
    now: { openRule },
  },
});

async function fill(boxId: string, value: string): Promise<void> {
  const box = document.getElementById(boxId);
  if (!(box instanceof HTMLInputElement || box instanceof HTMLSelectElement)) {
    throw new Error(`no box ${boxId}`);
  }
  const proto =
    box instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await acted(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const save = async () => {
  await click(button(words.saveCommissionRule));
  await settled();
};
const typed = () =>
  ['commission-amount', 'commission-from'].map(
    (box) => (document.getElementById(box) as HTMLInputElement).value,
  );

beforeEach(async () => {
  setCommissionRule.mockReset().mockResolvedValue({ ok: false, error: 'conflict' });
  await mount(
    <CommissionDialog
      coded={[partner(ASHA, 'Asha'), partner(BINA, 'Bina')]}
      rules={RULES}
      returnFocusTo={() => []}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
  await fill('commission-amount', '5');
  await fill('commission-from', '01-04-2027');
});
afterEach(unmount);

it('says which rule a colleague set, keeps what was typed, and passes with that rule read', async () => {
  const now = { basis: 'per_kw', amount: '750.00', effectiveFrom: '2026-10-01' };
  setCommissionRule.mockResolvedValueOnce(refused(now));
  await fill('commission-partner', ASHA);
  await save();
  expect(sent()).toMatchObject({
    partnerId: ASHA,
    seen: { openRule: { basis: 'percent', amount: '2.00', effectiveFrom: '2026-04-01' } },
  });
  const notice = document.activeElement?.textContent;
  expect(notice).toContain(en.common.changed.heading);
  expect(notice).toContain('Share of the order value, 2.00%. From 01-04-2026.');
  expect(notice).toContain('Amount per kW, ₹750.00. From 01-10-2026.');
  expect(typed()).toEqual(['5', '01-04-2027']);
  await save();
  expect(sent()).toMatchObject({ partnerId: ASHA, amount: '5', seen: { openRule: now } });
});

it('takes what it was told of one partner’s rule for no other partner', async () => {
  const now = { basis: 'fixed', amount: '500.00', effectiveFrom: '2026-10-01' };
  setCommissionRule.mockResolvedValueOnce(refused(now));
  await save();
  expect(sent()).toMatchObject({ partnerId: null, seen: { openRule: null } });
  expect(document.body.textContent).toContain(en.common.notSet);
  // Neither has a rule on the page; the one told of is the default's.
  await fill('commission-partner', BINA);
  expect(document.body.textContent).not.toContain(en.common.changed.heading);
  await save();
  expect(sent()).toMatchObject({ partnerId: BINA, seen: { openRule: null } });
});
