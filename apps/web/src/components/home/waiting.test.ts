import { HomeWaitingDto, newId, type StaffRoleKey } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { intersectGrants } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { homeReach } from '../../screens/menu-access';
import { waitingLines } from '../../screens/home-waiting';
import { WaitingLineItem } from './waiting';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));

const NOW = new Date('2026-12-23T05:50:00Z');
const words = en.home.waiting.kind.orders_held;

/** Home's line of the orders held for credit in one company, as a person of the role reads it. */
async function heldLine(role: StaffRoleKey, orders: Record<string, unknown>[]): Promise<string> {
  const at = '2026-12-21T03:30:00.000Z';
  const part = HomeWaitingDto.parse({
    kind: 'orders_held',
    entityId: 1,
    count: orders.length,
    at,
    time: 'since',
    next: null,
    rows: orders.map((order, n) => ({
      id: newId(),
      at,
      accountId: newId(),
      name: `Dealer ${String(n + 1)}`,
      number: `SO-${String(n + 1)}`,
      amount: '24000.00',
      ...order,
    })),
  });
  const entities = [
    {
      entityId: 1,
      entityName: 'A company',
      teamId: null,
      roleKey: role,
      grants: [...grantsForRole(role)],
    },
  ];
  const [line] = waitingLines([part]);
  if (line === undefined) throw new Error('no line');
  const reach = homeReach(entities, [1], newId(), intersectGrants(entities));
  const page = await renderToReadableStream(await WaitingLineItem({ line, reach, now: NOW }));
  return (await new Response(page).text()).replaceAll(/<!-- -->/g, '').replaceAll('&#x27;', "'");
}

describe('the orders held for credit on Home', () => {
  const over = { reason: 'credit_limit_exceeded', overBy: '74000.00' };
  const button = en.home.waiting.button;

  it('names by how much one is over today, to whoever is told', async () => {
    const line = await heldLine('executive', [over]);
    expect(line).toContain('₹74,000 over the limit');
    expect(line).toContain(button.decide);
  });

  it('says of one whose credit is in order that it can be confirmed, with nothing to decide', async () => {
    const line = await heldLine('executive', [{ ready: true }]);
    expect(line).toContain('The order of Dealer 1 can be confirmed');
    expect(line).toContain('The credit is in order now.');
    expect(line).not.toContain(button.decide);
    expect(line).toContain(button.open);
    expect(await heldLine('executive', [{ ready: true }, { ready: true }])).toContain(
      '2 orders held for credit can be confirmed',
    );
  });

  it('counts the ones that can be confirmed among those that wait', async () => {
    const line = await heldLine('executive', [over, { ready: true }]);
    expect(line).toContain('1 of them can be confirmed now.');
    expect(line).toContain(button.decide);
  });

  it('tells someone who does not decide that it waits, and for whom', async () => {
    const line = await heldLine('general_manager', [{}]);
    expect(line).toContain(words.cannot);
    expect(line).not.toContain('74,000');
  });
});
